let noSpoilers=typeof location!=='undefined'&&/(?:^|[?&])spoilers=off(?:&|$)/i.test(location.search);
if(noSpoilers){document.documentElement?.classList?.add('no-spoilers');document.querySelector('#view-mode').textContent='No Spoilers Mode'}
// Compatible with Safari on iOS 15; avoid newer timeout and array APIs.
function lastItem(items){return items[items.length-1]}
const dateFormatters=new Map();
function dateFormatter(options){
 const key=JSON.stringify(options);
 if(!dateFormatters.has(key))dateFormatters.set(key,new Intl.DateTimeFormat('en-US',options));
 return dateFormatters.get(key);
}
function setHTML(selector,html){
 const node=document.querySelector(selector);
 if(node.innerHTML!==html)node.innerHTML=html;
}
let renderPending=false;
function scheduleRender(){
 if(renderPending)return;
 renderPending=true;
 setTimeout(()=>{
  renderPending=false;
  syncTeamScores();render();renderLeagues();updateEloDate();
 },40);
}

let refreshRequests=null;
const pendingRequests=new Map();
function fetchJSON(url){
 const requests=refreshRequests||pendingRequests;
 if(requests.has(url))return requests.get(url);
 const request=(async()=>{
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(url,{signal:controller.signal});
   if(!response.ok)throw Error(response.status);
   return await response.json();
  }finally{clearTimeout(timeout)}
 })();
 requests.set(url,request);
 request.then(()=>{if(requests===pendingRequests)requests.delete(url)},()=>requests.delete(url));
 return request;
}
const teams=[{id:'130',path:'football/college-football',name:'Michigan Wolverines',short:'Michigan',mark:'M',color:'#00274c',league:'NCAA · FOOTBALL'},{id:'2',path:'baseball/mlb',name:'Boston Red Sox',short:'Red Sox',mark:'B',color:'#bd3039',league:'MLB · BASEBALL'},{id:'17',path:'football/nfl',name:'New England Patriots',short:'Patriots',mark:'NE',color:'#c53748',league:'NFL · FOOTBALL'},{id:'16',path:'football/nfl',name:'Minnesota Vikings',short:'Vikings',mark:'MIN',color:'#4f2683',league:'NFL · FOOTBALL'},{id:'41',path:'basketball/mens-college-basketball',name:'UConn Huskies',short:'Connecticut',mark:'U',color:'#365775',league:'NCAA · MEN’S BASKETBALL'},{id:'41',path:'basketball/womens-college-basketball',name:'UConn Huskies',short:'Connecticut',mark:'U',color:'#365775',league:'NCAA · WOMEN’S BASKETBALL'},{id:'127',path:'basketball/mens-college-basketball',name:'Michigan State Spartans',short:'Michigan State',mark:'S',color:'#31725c',league:'NCAA · MEN’S BASKETBALL'}];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data=[],busy=false;
function date(d){
 if(d==null||d===''||!Number.isFinite(new Date(d).getTime()))return 'Date TBD';
 const parts=dateFormatter({timeZone:'America/New_York',weekday:'short',month:'numeric',day:'numeric'}).formatToParts(new Date(d));
 const part=k=>parts.find(p=>p.type===k).value;
 return `${part('weekday')} ${part('month')}/${part('day')}`;
}
function time(d){return d==null||d===''||!Number.isFinite(new Date(d).getTime())?'Time TBD':dateFormatter({timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).format(new Date(d))}
function updateToday(){document.querySelector('#today').textContent=date(new Date())}
updateToday();

const mlbTeamSlugs=['','orioles','redsox','angels','whitesox','guardians','tigers','royals','brewers','twins','yankees','athletics','mariners','rangers','bluejays','braves','cubs','reds','astros','dodgers','nationals','mets','phillies','pirates','cardinals','padres','giants','rockies','marlins','dbacks','rays'];
function espnTeamURL(path,id){if(path==='baseball/mlb')return 'https://www.mlb.com/'+(mlbTeamSlugs[id]||'team');return `https://www.espn.com/${path.split('/')[1]}/team/_/id/${encodeURIComponent(id)}`}
function teamLink(name,path,id){return id?`<a href="${espnTeamURL(path,id)}" target="_blank" rel="noopener">${esc(name)}</a>`:esc(name)}
function comp(e){return e?.competitions?.[0]}
function statusType(e){return {...e?.status?.type,...comp(e)?.status?.type}}
function state(e){return statusType(e).state}
function condition(e){
 const type=statusType(e);
 const text=[type.name,type.description,type.detail,type.shortDetail].filter(Boolean).join(' ').replace(/_/g,' ');
 if(/cancel/i.test(text))return 'Canceled';
 if(/postpon/i.test(text))return 'Postponed';
 if(/suspend/i.test(text))return 'Suspended';
 if(/delay/i.test(text))return 'Delayed';
 return '';
}
function status(e){return condition(e)||statusType(e).shortDetail||statusType(e).detail||(state(e)==='post'&&statusType(e).completed!==false?'Final':'Scheduled')}
function isCanceled(e){return condition(e)==='Canceled'}
function isUnresolved(e){return ['Postponed','Delayed','Suspended'].includes(condition(e))}
function isLive(e){return state(e)==='in'&&!condition(e)}
function isFinal(e){return state(e)==='post'&&!condition(e)&&statusType(e).completed!==false}
function isResult(e){return isFinal(e)||isCanceled(e)}
function upsetLabel(e,path){
 if(noSpoilers)return '';
 if(!['football/college-football','football/nfl','basketball/mens-college-basketball'].includes(path)||(!isFinal(e)&&!isLive(e)))return '';
 if(isLive(e)){
  const type=statusType(e);
  const halftime=[type.name,type.description,type.detail,type.shortDetail].some(value=>/\bhalf[ _-]?time\b/i.test(String(value||'').replace(/_/g,' ')));
  const period=Number(comp(e)?.status?.period??e?.status?.period);
  if(!halftime&&(!Number.isFinite(period)||period<(path==='basketball/mens-college-basketball'?2:3)))return '';
 }
 // Team schedules can omit rankings; use the matching college scoreboard event.
 const rankedEvent=leagueData.filter((d,i)=>leagues[i].path===path).flatMap(d=>d?.events||[]).find(other=>String(other.id)===String(e.id));
 const competitors=comp(e)?.competitors||[];
 if(competitors.length!==2)return '';
 const points=competitors.map(c=>{const value=score(c);return value==null||String(value).trim()===''?NaN:Number(value)});
 if(points.some(n=>!Number.isFinite(n)))return '';
 const ranks=competitors.map(c=>{
  const rank=path==='football/nfl'?nflEloRating(e,c):c.curatedRank?.current??comp(rankedEvent)?.competitors?.find(other=>String(other.team?.id)===String(c.team?.id))?.curatedRank?.current;
  const n=Number(rank);
  return (path==='football/nfl'?Number.isFinite(n):Number.isInteger(n))&&n>0?n:NaN;
 });
 if(ranks.some(n=>!Number.isFinite(n))||ranks[0]===ranks[1])return '';
 const underdog=(path==='football/nfl'?ranks[0]<ranks[1]:ranks[0]>ranks[1])?0:1,favorite=1-underdog;
 if(path!=='football/nfl'&&ranks[favorite]>25)return '';
 const margin=points[underdog]-points[favorite];
 if(isLive(e))return margin>=(path==='basketball/mens-college-basketball'?-9:-7)?'<span class="upset upset-watch">Upset watch</span>':'';
 return margin>0?'<span class="upset">Upset</span>':'';
}

// Verified pregame ratings provide a dated fallback when cross-origin fetching fails.
// Source: https://nflanalytic.com/data/predictions.json (retrieved 2026-10-11).
const bundledNFLElo={"site":"nflanalytic.com","season":2026,"updated":"2026-10-10","weeks":{"1":[{"gameday":"2026-09-09","home":"SEA","away":"NE","elo_home":1674.6,"elo_away":1592.8,"locked":"2026-08-12"},{"gameday":"2026-09-10","home":"LA","away":"SF","elo_home":1614.7,"elo_away":1559.4,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"PIT","away":"ATL","elo_home":1516,"elo_away":1470.3,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"IND","away":"BAL","elo_home":1469.4,"elo_away":1553.4,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"HOU","away":"BUF","elo_home":1605.6,"elo_away":1615.9,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"CAR","away":"CHI","elo_home":1426.3,"elo_away":1528.7,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"JAX","away":"CLE","elo_home":1565.9,"elo_away":1419.9,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"DET","away":"NO","elo_home":1563.9,"elo_away":1435.3,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"TEN","away":"NYJ","elo_home":1349.8,"elo_away":1361.5,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"CIN","away":"TB","elo_home":1480.4,"elo_away":1488.4,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"LAC","away":"ARI","elo_home":1530.9,"elo_away":1394.4,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"MIN","away":"GB","elo_home":1556.1,"elo_away":1535.9,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"LV","away":"MIA","elo_home":1351,"elo_away":1459.1,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"PHI","away":"WAS","elo_home":1581.2,"elo_away":1458.2,"locked":"2026-08-12"},{"gameday":"2026-09-13","home":"NYG","away":"DAL","elo_home":1419.3,"elo_away":1460.7,"locked":"2026-08-12"},{"gameday":"2026-09-14","home":"KC","away":"DEN","elo_home":1508.2,"elo_away":1612.6,"locked":"2026-08-12"}],"2":[{"gameday":"2026-09-17","home":"BUF","away":"DET","elo_home":1635.5,"elo_away":1567.3,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"ATL","away":"CAR","elo_home":1455.6,"elo_away":1400.4,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"HOU","away":"CIN","elo_home":1586.1,"elo_away":1497.3,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"TB","away":"CLE","elo_home":1471.5,"elo_away":1405.4,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"NYJ","away":"GB","elo_home":1390.2,"elo_away":1513.3,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"CHI","away":"MIN","elo_home":1554.5,"elo_away":1578.7,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"BAL","away":"NO","elo_home":1579.4,"elo_away":1431.9,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"TEN","away":"PHI","elo_home":1321.1,"elo_away":1586.8,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"NE","away":"PIT","elo_home":1584.4,"elo_away":1530.7,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"DEN","away":"JAX","elo_home":1577.6,"elo_away":1580.5,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"LAC","away":"LV","elo_home":1495.8,"elo_away":1381.8,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"SF","away":"MIA","elo_home":1593.8,"elo_away":1428.3,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"ARI","away":"SEA","elo_home":1429.6,"elo_away":1683,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"DAL","away":"WAS","elo_home":1439.2,"elo_away":1452.7,"locked":"2026-09-15"},{"gameday":"2026-09-20","home":"KC","away":"IND","elo_home":1543.2,"elo_away":1443.4,"locked":"2026-09-15"},{"gameday":"2026-09-21","home":"LA","away":"NYG","elo_home":1580.3,"elo_away":1440.8,"locked":"2026-09-15"}],"3":[{"gameday":"2026-09-24","home":"GB","away":"ATL","elo_home":1523.8,"elo_away":1412.9,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"CLE","away":"CAR","elo_home":1425.5,"elo_away":1443.1,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"PIT","away":"CIN","elo_home":1510.9,"elo_away":1532.4,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"IND","away":"HOU","elo_home":1435.6,"elo_away":1551.1,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"MIA","away":"KC","elo_home":1415.3,"elo_away":1551,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"BUF","away":"LAC","elo_home":1650.9,"elo_away":1461.5,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"JAX","away":"NE","elo_home":1562.8,"elo_away":1604.1,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"DET","away":"NYJ","elo_home":1551.9,"elo_away":1379.6,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"WAS","away":"SEA","elo_home":1427,"elo_away":1696.8,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"NYG","away":"TEN","elo_home":1426.1,"elo_away":1314.6,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"SF","away":"ARI","elo_home":1606.7,"elo_away":1415.8,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"TB","away":"MIN","elo_home":1451.3,"elo_away":1599.3,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"DAL","away":"BAL","elo_home":1464.8,"elo_away":1550.6,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"NO","away":"LV","elo_home":1460.7,"elo_away":1416.1,"locked":"2026-09-22"},{"gameday":"2026-09-27","home":"DEN","away":"LA","elo_home":1595.4,"elo_away":1595,"locked":"2026-09-22"},{"gameday":"2026-09-28","home":"CHI","away":"PHI","elo_home":1534,"elo_away":1593.3,"locked":"2026-09-22"}],"4":[{"gameday":"2026-10-04","home":"NYG","away":"ARI","elo_home":1435.7,"elo_away":1408.7,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"HOU","away":"DAL","elo_home":1538.4,"elo_away":1454.7,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"TB","away":"GB","elo_home":1437,"elo_away":1482.7,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"CIN","away":"JAX","elo_home":1519.7,"elo_away":1596.1,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"PHI","away":"LA","elo_home":1562,"elo_away":1581.4,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"BUF","away":"NE","elo_home":1659,"elo_away":1570.9,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"CHI","away":"NYJ","elo_home":1565.2,"elo_away":1371.3,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"BAL","away":"TEN","elo_home":1560.7,"elo_away":1305.1,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"MIN","away":"MIA","elo_home":1613.6,"elo_away":1395.7,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"SF","away":"DEN","elo_home":1613.8,"elo_away":1609,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"LV","away":"KC","elo_home":1442.7,"elo_away":1570.6,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"SEA","away":"LAC","elo_home":1681.2,"elo_away":1453.4,"locked":"2026-10-04"},{"gameday":"2026-10-04","home":"CAR","away":"DET","elo_home":1430.6,"elo_away":1560.2,"locked":"2026-10-04"},{"gameday":"2026-10-05","home":"NO","away":"ATL","elo_home":1434.2,"elo_away":1454.1,"locked":"2026-10-04"}],"5":[{"gameday":"2026-10-08","home":"DAL","away":"TB","elo_home":1475.4,"elo_away":1423,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"JAX","away":"PHI","elo_home":1612.3,"elo_away":1544.8,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"GB","away":"CHI","elo_home":1496.6,"elo_away":1574.2,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"MIA","away":"CIN","elo_home":1390,"elo_away":1503.5,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"NYJ","away":"CLE","elo_home":1362.4,"elo_away":1453.1,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"TEN","away":"HOU","elo_home":1300,"elo_away":1517.7,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"PIT","away":"IND","elo_home":1508.5,"elo_away":1476.7,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"NE","away":"LV","elo_home":1588.8,"elo_away":1432.4,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"NO","away":"MIN","elo_home":1401.2,"elo_away":1619.3,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"WAS","away":"NYG","elo_home":1414.3,"elo_away":1455.2,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"LAC","away":"DEN","elo_home":1447.1,"elo_away":1589.1,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"ARI","away":"DET","elo_home":1389.2,"elo_away":1537.1,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"SEA","away":"SF","elo_home":1687.5,"elo_away":1633.7,"locked":"2026-10-06"},{"gameday":"2026-10-11","home":"ATL","away":"BAL","elo_home":1487.1,"elo_away":1565.7,"locked":"2026-10-06"},{"gameday":"2026-10-12","home":"LA","away":"BUF","elo_home":1598.6,"elo_away":1641,"locked":"2026-10-06"}]}};
const nflAbbreviations={'1':'ATL','2':'BUF','3':'CHI','4':'CIN','5':'CLE','6':'DAL','7':'DEN','8':'DET','9':'GB','10':'TEN','11':'IND','12':'KC','13':'LV','14':'LAR','15':'MIA','16':'MIN','17':'NE','18':'NO','19':'NYG','20':'NYJ','21':'PHI','22':'ARI','23':'PIT','24':'LAC','25':'SF','26':'SEA','27':'TB','28':'WAS','29':'CAR','30':'JAX','33':'BAL','34':'HOU'};
function eloTeam(team){const abbreviation=String(team?.abbreviation||nflAbbreviations[team?.id]||'').toUpperCase();return {LA:'LAR',STL:'LAR',OAK:'LV',SD:'LAC',WSH:'WAS'}[abbreviation]||abbreviation}
function parseNFLElo(payload){
 if(payload?.site!=='nflanalytic.com'||!Number.isInteger(payload.season)||!payload.weeks||typeof payload.weeks!=='object'||Array.isArray(payload.weeks))return null;
 const games=Object.entries(payload.weeks).filter(([week,rows])=>/^\d+$/.test(week)&&Array.isArray(rows)).flatMap(([week,rows])=>rows.map(g=>({...g,week:Number(week)}))).filter(g=>
  g&&/^\d{4}-\d{2}-\d{2}$/.test(g.gameday)&&/^\d{4}-\d{2}-\d{2}$/.test(g.locked)&&g.locked<=g.gameday&&g.gameday.startsWith(String(payload.season))&&
  [g.elo_home,g.elo_away].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>0)&&g.home&&g.away);
 return games.length?{season:payload.season,updated:payload.updated,games}:null;
}
let nflElo=parseNFLElo(bundledNFLElo),nflEloLoaded=0;
async function loadNFLElo(){
 if(nflEloLoaded&&Date.now()-nflEloLoaded<3600000)return;
 try{
  const parsed=parseNFLElo(await fetchJSON('nfl-elo.json?v='+Math.floor(Date.now()/3600000)));
  if(parsed&&(!nflElo||parsed.season>nflElo.season||(parsed.season===nflElo.season&&String(parsed.updated)>=String(nflElo.updated)))){nflElo=parsed;nflEloLoaded=Date.now()}
 }catch{/* Retain verified pregame data, never substitute current postgame ratings. */}
}
function nflEloGame(e){
 if(!nflElo||e?.season?.type===1||e?.season?.type===3)return null;
 if(e?.season?.year!=null&&Number(e.season.year)!==nflElo.season)return null;
 const competitors=comp(e)?.competitors||[];
 const home=eloTeam(competitors.find(c=>c.homeAway==='home')?.team),away=eloTeam(competitors.find(c=>c.homeAway==='away')?.team);
 const matches=nflElo.games.filter(g=>mlbDate(e)===g.gameday&&eloTeam({abbreviation:g.home})===home&&eloTeam({abbreviation:g.away})===away);
 return matches.length===1?matches[0]:null;
}
function nflEloRating(e,c){const game=nflEloGame(e);return game&&(c.homeAway==='home'?game.elo_home:c.homeAway==='away'?game.elo_away:null)}
function nflEloRank(e,c){
 const game=nflEloGame(e);
 if(!game)return null;
 const ratings=new Map();
 // Rank each week's published pregame ratings; carry bye teams forward.
 nflElo.games.filter(g=>g.week<=game.week).slice().sort((a,b)=>a.week-b.week).forEach(g=>{
  ratings.set(eloTeam({abbreviation:g.home}),g.elo_home);
  ratings.set(eloTeam({abbreviation:g.away}),g.elo_away);
 });
 const team=eloTeam(c.team),rating=ratings.get(team);
 if(ratings.size!==32||rating==null)return null;
 // Equal ratings share a position; the next position skips the tied places.
 return 1+[...ratings.values()].filter(value=>value>rating).length;
}
function updateEloDate(){const node=document.querySelector('#elo-updated');if(node)node.textContent=' · ratings updated '+(nflElo?.updated||'unavailable')}
function eloLabel(e,c,path){
 if(path!=='football/nfl')return '';
 const rank=nflEloRank(e,c);
 return rank==null?'':`<small class="rank" aria-label="Elo ranking ${rank}">${rank}</small>`;
}

function eventTime(e){return e?.date?new Date(e.date).getTime():NaN}
function chronological(a,b){const x=eventTime(a),y=eventTime(b);return (Number.isFinite(x)?x:Infinity)-(Number.isFinite(y)?y:Infinity)}
function isUpcoming(e,now=Date.now()){return state(e)==='pre'&&!condition(e)&&eventTime(e)>=now}
function gameTime(e){return comp(e)?.dateValid===false||/TBD|TBA/i.test(status(e))?'Time TBD':time(e.date)}
function score(c){return c.score?.displayValue??c.score?.value??c.score??'–'}
function gameScore(e,c){if(noSpoilers)return '';return state(e)==='pre'||isCanceled(e)?'–':esc(score(c))}
function matchupPrefix(e,t){return comp(e)?.competitors?.find(c=>String(c.team?.id)===t.id)?.homeAway==='away'?'at':'vs'}
function opponentLink(e,t){const opponent=comp(e)?.competitors?.find(c=>String(c.team?.id)!==t.id)?.team;return teamLink(opponent?.displayName||'Opponent TBD',t.path,opponent?.id)}
function opponents(e,t){return comp(e)?.competitors?.find(c=>String(c.team?.id)!==t.id)?.team?.displayName||'Opponent TBD'}
const mlbSchedules=new Map();
const mlbGames=new Map();
function mlbDate(e){
 if(!Number.isFinite(eventTime(e)))return '';
 const parts=dateFormatter({timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(e.date));
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
}
function mlbName(name){return String(name||'').toLowerCase().replace(/^(oakland|sacramento) /,'').replace(/[^a-z0-9]/g,'')}
function matchMLBGame(e,games){
 const competitors=comp(e)?.competitors||[];
 const home=competitors.find(c=>c.homeAway==='home')?.team?.displayName;
 const away=competitors.find(c=>c.homeAway==='away')?.team?.displayName;
 if(!home||!away||!Number.isFinite(eventTime(e)))return null;
 const number=comp(e)?.gameNumber??e.gameNumber;
 const matches=games.filter(g=>/^\d+$/.test(String(g.gamePk))&&mlbName(g.teams?.home?.team?.name)===mlbName(home)&&mlbName(g.teams?.away?.team?.name)===mlbName(away)&&Math.abs(new Date(g.gameDate).getTime()-eventTime(e))<=5*60000&&(number==null||String(number)===String(g.gameNumber)));
 return matches.length===1?matches[0].gamePk:null;
}
async function loadMLBLinks(){
 const events=[...teams.flatMap((t,i)=>t.path==='baseball/mlb'?(data[i]?.events||[]):[]),...(leagueData[0]?.events||[])];
 const years=[...new Set(events.filter(e=>Number.isFinite(eventTime(e))).map(e=>new Date(e.date).getUTCFullYear()))];
 await Promise.allSettled(years.map(async year=>{
  const cached=mlbSchedules.get(year);
  if(cached&&Date.now()-cached.loaded<300000)return;
  try{
   const schedule=await fetchJSON(`https://statsapi.mlb.com/api/v1/schedule?sportId=1&season=${year}&fields=dates,games,gamePk,gameDate,gameNumber,teams,home,away,team,name`);
   if(!Array.isArray(schedule.dates))return;
   mlbSchedules.set(year,{loaded:Date.now(),games:schedule.dates.flatMap(d=>d.games||[])});
  }catch{/* Scores still work when the optional link lookup is unavailable. */}
 }));
 mlbGames.clear();
 events.forEach(e=>{const pk=matchMLBGame(e,mlbSchedules.get(new Date(e.date).getUTCFullYear())?.games||[]);if(pk)mlbGames.set(String(e.id),pk)});
}
function gameLink(e,label,path){
 if(path==='baseball/mlb'){
  const pk=mlbGames.get(String(e.id));
  const day=mlbDate(e);
  const url=pk?'https://www.mlb.com/gameday/'+pk:'https://www.mlb.com/scores'+(day?'/'+day:'');
  return `<a data-game="${esc(e.id)}" href="${url}" target="_blank" rel="noopener noreferrer" title="${pk?'View MLB Gameday':'View MLB scores'+(day?' for '+day:'')}">${esc(label)}</a>`;
 }
 const links=[...(e?.links||[]),...(comp(e)?.links||[])];
 const valid=link=>{try{const url=new URL(link.href);return url.protocol==='https:'&&(url.hostname==='espn.com'||url.hostname.endsWith('.espn.com'))}catch{return false}};
 const link=links.find(l=>valid(l)&&(l.rel||[]).includes('summary'))||links.find(valid);
 return link?`<a href="${esc(link.href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:esc(label);
}
let highlightData={games:{}},highlightsLoaded=0;
async function loadHighlights(){
 if(highlightsLoaded&&Date.now()-highlightsLoaded<900000)return;
 try{
  const payload=await fetchJSON('highlights.json?v='+Math.floor(Date.now()/900000));
  if(payload?.schema===1&&payload.games&&typeof payload.games==='object'&&!Array.isArray(payload.games)){
   highlightData=payload;highlightsLoaded=Date.now();
  }
 }catch{/* Keep verified links; unmatched games retain the search fallback. */}
}
function verifiedHighlight(e,path){
 const entry=highlightData.games?.[path+':'+String(e.id)];
 if(!entry||entry.sport!==path||String(entry.eventId)!==String(e.id)||!isFinal(e))return '';
 const when=eventTime(e),age=Date.now()-when;
 if(!Number.isFinite(when)||age<0||age>14*86400000||new Date(entry.date).getTime()!==when)return '';
 const ids=(comp(e)?.competitors||[]).map(c=>String(c.team?.id||'')).sort();
 if(ids.length!==2||ids.some(id=>!id)||!Array.isArray(entry.teamIds)||entry.teamIds.length!==2||ids.join('|')!==entry.teamIds.slice().sort().join('|'))return '';
 return typeof entry.videoId==='string'&&/^[A-Za-z0-9_-]{11}$/.test(entry.videoId)?'https://www.youtube.com/watch?v='+entry.videoId:'';
}
let competitiveData={games:{}},competitiveLoaded=0,showCompetitive=false;
async function loadCompetitive(){
 if(!noSpoilers||competitiveLoaded&&Date.now()-competitiveLoaded<900000)return;
 try{
  const payload=await fetchJSON('competitive-games.json?v='+Math.floor(Date.now()/900000));
  if(payload?.schema===1&&payload.games&&typeof payload.games==='object'&&!Array.isArray(payload.games)){
   competitiveData=payload;competitiveLoaded=Date.now();
  }
 }catch{/* Optional tags never block scores or highlights. */}
}
function competitiveBadge(e,path){
 if(!noSpoilers||!showCompetitive||!isFinal(e))return '';
 const competitors=comp(e)?.competitors||[],values=competitors.map(c=>score(c));
 const valid=values.length===2&&values.every(v=>v!==null&&v!==''&&/^[0-9]+(?:\.[0-9]+)?$/.test(String(v)));
 const limit=path==='baseball/mlb'?1:path.startsWith('basketball/')?5:7;
 const close=valid&&Math.abs(Number(values[0])-Number(values[1]))<=limit;
 const entry=competitiveData.games?.[path+':'+String(e.id)],when=eventTime(e),age=Date.now()-when;
 const ids=competitors.map(c=>String(c.team?.id||'')).sort();
 const verified=entry&&entry.sport===path&&String(entry.eventId)===String(e.id)&&Number.isFinite(when)&&age>=0&&age<=14*86400000&&new Date(entry.date).getTime()===when&&ids.length===2&&ids.every(Boolean)&&Array.isArray(entry.teamIds)&&entry.teamIds.length===2&&ids.join('|')===entry.teamIds.slice().sort().join('|');
 return close||verified?'<span class="competitive-tag">Competitive game</span>':'';
}
function highlightsLink(e,path,events=[]){
 if(!isFinal(e)||!Number.isFinite(eventTime(e)))return '';
 const competitors=comp(e)?.competitors||[];
 const names=competitors.slice().sort((a,b)=>(a.homeAway==='home')-(b.homeAway==='home')).map(c=>c.team?.displayName||c.team?.shortDisplayName);
 if(names.length!==2||names.some(name=>!name))return '';
 const sports={'baseball/mlb':'MLB baseball','football/nfl':'NFL football','football/college-football':'college football','basketball/mens-college-basketball':"men's college basketball",'basketball/womens-college-basketball':"women's college basketball"};
 const calendarDate=d=>dateFormatter({timeZone:'America/New_York',year:'numeric',month:'long',day:'numeric'}).format(new Date(d));
 const fullDate=calendarDate(e.date);
 let gameNumber='';
 if(path==='baseball/mlb'){
  const explicit=comp(e)?.gameNumber??e.gameNumber;
  if((typeof explicit==='number'||typeof explicit==='string')&&/^[12]$/.test(String(explicit)))gameNumber=' Game '+explicit;
  else{
   const teamIDs=competitors.map(c=>String(c.team?.id||'')).sort().join('|');
   const sameDay=events.filter(other=>!condition(other)&&Number.isFinite(eventTime(other))&&calendarDate(other.date)===fullDate&&(comp(other)?.competitors||[]).map(c=>String(c.team?.id||'')).sort().join('|')===teamIDs).slice().sort(chronological);
   if(competitors.every(c=>c.team?.id)&&sameDay.length===2&&sameDay[0].id!==sameDay[1].id&&eventTime(sameDay[0])!==eventTime(sameDay[1])){
    const index=sameDay.findIndex(other=>other.id===e.id);
    if(index>=0)gameNumber=' Game '+(index+1);
   }
  }
 }
 const direct=verifiedHighlight(e,path);
 const query=names.join(' vs ')+ ' '+(sports[path]||path)+' '+fullDate+gameNumber+' highlights';
 return `<a class="highlights-link" href="${direct||'https://www.youtube.com/results?search_query='+esc(encodeURIComponent(query))}" target="_blank" rel="noopener noreferrer"><svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 16 16" style="vertical-align:-2px;margin-right:4px" fill="none"><rect x="1" y="2.5" width="14" height="11" rx="2" stroke="currentColor"/><path d="M6 5v6l5-3z" fill="currentColor"/></svg>${direct?'Watch highlights':'Find highlights'}</a>`;
}
function gameFooter(e,path,events=[]){
 const highlights=highlightsLink(e,path,events),badge=noSpoilers?competitiveBadge(e,path):upsetLabel(e,path);
 return highlights||badge?`<div class="gamefooter">${highlights}${badge}</div>`:'';
}
function broadcastNetworks(e){
 const competition=comp(e)||{},names=[],seen=new Set();
 const add=name=>{
  if(typeof name!=='string')return;
  const text=name.trim(),key=text.toLowerCase();
  if(!text||/^(tbd|tba)$/i.test(text)||seen.has(key))return;
  seen.add(key);names.push(text);
 };
 const entries=[...(Array.isArray(competition.geoBroadcasts)?competition.geoBroadcasts:[]),...(Array.isArray(competition.broadcasts)?competition.broadcasts:[])];
 entries.forEach(b=>{
  if(!b||String(b.type?.id)==='5'||/radio/i.test(b.type?.shortName||''))return;
  if(Array.isArray(b.names))b.names.forEach(add);
  add(b.media?.shortName);
 });
 if(!names.length)add(competition.broadcast);
 return names.join(' / ');
}
function broadcastSuffix(e){const networks=broadcastNetworks(e);return networks?' · '+networks:''}
function gameDateTime(e,path){return gameLink(e,date(e.date)+(state(e)==='pre'&&!condition(e)?' · '+gameTime(e):'')+broadcastSuffix(e),path)}
function gameHeading(e,path,livePrefix=''){
 if(noSpoilers)return esc(date(e.date));
 const detail=state(e)==='pre'&&!condition(e)?'':status(e).replace(/\s*\b(?:ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT|UTC|GMT)\b/g,'').trim();
 if(isLive(e))return gameLink(e,livePrefix+date(e.date)+(detail?' · '+detail:'')+broadcastSuffix(e),path);
 if(isResult(e)||condition(e))return gameLink(e,date(e.date)+(detail?' · '+detail:'')+broadcastSuffix(e),path);
 return gameDateTime(e,path)+(detail?' · '+esc(detail):'');
}
function relevant(e,now=Date.now()){
 const delta=eventTime(e)-now;
 if(isLive(e))return true;
 // Keep recent disruptions visible without promoting old season-long postponements.
 if(isUnresolved(e))return Number.isFinite(delta)&&delta>=-3*86400000&&delta<=7*86400000;
 if(isResult(e))return delta>=-2*86400000&&delta<=0;
 return isUpcoming(e,now)&&delta<=7*86400000;
}
function feedNotice(d){return d?.partial||d?.stale?'<p class="details" role="status">Some scores may be out of date. Retrying automatically.</p>':''}
const favoritesKey='scoreboard.favoritesCollapsed';
const favoritesToggle=document.querySelector('#favorites-toggle');
function readFavoritesPreference(){
 try{return localStorage.getItem(favoritesKey)==='1'}catch{return false}
}
let favoritesCollapsed=readFavoritesPreference();
favoritesToggle.onclick=()=>{
 favoritesCollapsed=!favoritesCollapsed;
 try{localStorage.setItem(favoritesKey,favoritesCollapsed?'1':'0')}catch{}
 render();
};
function favoritesSummary(now){
 if(noSpoilers)return '';
 const formatter=dateFormatter({timeZone:'America/New_York',year:'numeric',month:'numeric',day:'numeric'});
 const today=formatter.format(now),games=new Set(),live=new Set();
 teams.forEach((team,i)=>{
  const feed=data[i];
  if(!feed||feed.error||feed.stale)return;
  for(const game of feed.events||[]){
   const start=eventTime(game);
   if(!Number.isFinite(start))continue;
   // Skip distant schedule entries before formatting dates on older devices.
   if(Math.abs(start-now)>25*3600000&&state(game)!=='in')continue;
   if(isCanceled(game)||condition(game)==='Postponed')continue;
   const key=team.path+':'+(game.id||team.id+':'+start);
   if(formatter.format(start)===today)games.add(key);
   if(isLive(game))live.add(key);
  }
 });
 return (games.size?' · '+games.size+(games.size===1?' game':' games')+' today':'')+(live.size?' · '+live.size+' live':'');
}
function render(){
 const now=Date.now();
 favoritesToggle.setAttribute('aria-expanded',String(!favoritesCollapsed));
 document.querySelector('#cards').hidden=favoritesCollapsed;
 document.querySelector('#favorites-summary').textContent=favoritesCollapsed?favoritesSummary(now):'';
 if(favoritesCollapsed){
  setHTML('#cards','');
  return;
 }
 const cards=teams.map((t,i)=>{
  const d=data[i];
  if(!d)return '';
  const events=(d?.events||[]).slice().sort(chronological);
  const live=events.find(isLive);
  const pending=lastItem(events.filter(e=>isUnresolved(e)&&relevant(e,now)));
  const results=events.filter(isResult);
  const latest=lastItem(results.filter(e=>eventTime(e)<=now));
  const latestFinal=lastItem(events.filter(e=>isFinal(e)&&eventTime(e)<=now));
  const next=noSpoilers?null:events.find(e=>isUpcoming(e,now));
  const sameSeason=(a,b)=>{
   if(!a||!b)return false;
   const ay=a.season?.year,by=b.season?.year;
   if(ay!=null&&by!=null)return String(ay)===String(by);
   const seasonYear=e=>{const d=new Date(e.date),y=d.getUTCFullYear(),m=d.getUTCMonth();return t.path.includes('college-football')||t.path==='football/nfl'||t.path.includes('basketball')?(m>=6?y:y-1):y};
   return seasonYear(a)===seasonYear(b);
  };
  const daysUntilNext=next?(eventTime(next)-now)/86400000:Infinity;
  const nextWithinSeasonWindow=next&&(daysUntilNext<=7||(daysUntilNext<=35&&sameSeason(latestFinal,next)));
  const recent=noSpoilers?latestFinal:latest;
  const game=live||(!noSpoilers&&pending)||(recent&&relevant(recent,now)?recent:null)||(nextWithinSeasonWindow?next:null);
  if(d&&!d.error&&!game)return '';
  const inside=d?.error?'<p>Scores are temporarily unavailable. Try refreshing.</p>':!d?'<p>Loading scores…</p>':!game?'<p>No games available in the current schedule.</p>':`<div class="label ${live&&!noSpoilers?'live':''}">${gameHeading(game,t.path,'● LIVE · ')}</div>${(comp(game)?.competitors||[]).slice().sort((a,b)=>(a.homeAway==='home')-(b.homeAway==='home')).map(c=>`<div class="row"><span>${c.team?.logo?`<img src="${esc(c.team.logo)}" alt="" onerror="this.style.display='none'">`:''}${competitorRank(c,{path:t.path})}${eloLabel(game,c,t.path)}${teamLink(c.team?.shortDisplayName||c.team?.displayName,t.path,c.team?.id)}${cardRecord(game,c,t.path)?` <small class="teamrecord">(${esc(cardRecord(game,c,t.path))})</small>`:''}</span>${noSpoilers?'':`<span class="score">${gameScore(game,c)}</span>`}</div>`).join('')}<div class="details">${esc(comp(game)?.venue?.fullName||'')}</div>${gameFooter(game,t.path,events)}`;
  const html=`<article class="card" style="--accent:${t.color}"><div class="cardhead"><span class="team-icon"><img src="https://a.espncdn.com/i/teamlogos/${t.path.includes('college')?'ncaa':t.path.split('/')[1]}/500/${t.id}.png" alt="${esc(t.name)} logo" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="monogram" hidden>${t.mark}</span></span><div><div class="teamname">${teamLink(t.short,t.path,t.id)}</div><div class="league">${t.league}</div></div></div><div class="game">${inside}${feedNotice(d)}</div>${nextWithinSeasonWindow&&next.id!==game?.id?`<div class="next"><b>NEXT GAME</b>${gameDateTime(next,t.path)}<br>${matchupPrefix(next,t)} ${opponentLink(next,t)}</div>`:''}</article>`;
  const group=game?(isLive(game)?0:isUpcoming(game,now)?2:1):3;
  return {html,group,when:game?eventTime(game):NaN,index:i};
 }).filter(Boolean).sort((a,b)=>{
  if(a.group!==b.group)return a.group-b.group;
  const at=Number.isFinite(a.when)?a.when:null,bt=Number.isFinite(b.when)?b.when:null;
  if(at===null||bt===null)return at===bt?a.index-b.index:at===null?1:-1;
  return (a.group===1?bt-at:at-bt)||a.index-b.index;
 }).map(card=>card.html).join('');
 setHTML('#cards',cards||`<div class="empty">${teams.some((t,i)=>!data[i])?'Loading favorites…':noSpoilers?'No recent games.':'No live games, recent results, or games in the next seven days.'}</div>`);
}


// The official 2026-27 playoff schedule supplies placeholders before opponents advance.
const cfpSeeds={'61':1,'254':2,'87':3,'154':4,'251':5,'2633':6,'2390':7,'252':8,'84':9,'2641':10,'2294':11,'68':12};
const cfpSchedule=[{"id":"401874295","date":"2026-12-19T01:00Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874295/indiana-byu","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874295","date":"2026-12-19T01:00Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Fri, December 18th at 8:00 PM EST","shortDetail":"12/18 - 8:00 PM EST"}},"venue":{"id":"3801","fullName":"LaVell Edwards Stadium","address":{"city":"Provo","state":"UT","country":"USA"},"indoor":false},"notes":[{"type":"event","headline":"College Football Playoff First Round Game"}],"broadcasts":[{"market":"national","names":["ESPN"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ESPN","logo":"https://a.espncdn.com/guid/335fd2d2-97b9-336b-81ee-573eb6bdcffc/logos/default.png","darkLogo":""},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"252","abbreviation":"BYU","displayName":"BYU Cougars","shortDisplayName":"BYU"},"curatedRank":{"current":8}},{"homeAway":"away","team":{"id":"84","abbreviation":"IU","displayName":"Indiana Hoosiers","shortDisplayName":"Indiana"},"curatedRank":{"current":9}}]}]},{"id":"401874296","date":"2026-12-19T17:00Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874296/iowa-tennessee","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874296","date":"2026-12-19T17:00Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Sat, December 19th at 12:00 PM EST","shortDetail":"12/19 - 12:00 PM EST"}},"venue":{"id":"3853","fullName":"Neyland Stadium","address":{"city":"Knoxville","state":"TN","country":"USA"},"indoor":false},"notes":[{"type":"event","headline":"College Football Playoff First Round Game"}],"broadcasts":[{"market":"national","names":["ABC","ESPN"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ABC","logo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default.png","darkLogo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default-dark.png"},"lang":"en","region":"us"},{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ESPN","logo":"https://a.espncdn.com/guid/335fd2d2-97b9-336b-81ee-573eb6bdcffc/logos/default.png","darkLogo":""},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"2633","abbreviation":"TENN","displayName":"Tennessee Volunteers","shortDisplayName":"Tennessee"},"curatedRank":{"current":6}},{"homeAway":"away","team":{"id":"2294","abbreviation":"IOWA","displayName":"Iowa Hawkeyes","shortDisplayName":"Iowa"},"curatedRank":{"current":11}}]}]},{"id":"401874297","date":"2026-12-19T20:30Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874297/boise-st-texas","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874297","date":"2026-12-19T20:30Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Sat, December 19th at 3:30 PM EST","shortDetail":"12/19 - 3:30 PM EST"}},"venue":{"id":"3910","fullName":"DKR-Texas Memorial Stadium","address":{"city":"Austin","state":"TX","country":"USA"},"indoor":false},"notes":[{"type":"event","headline":"College Football Playoff First Round Game"}],"broadcasts":[{"market":"national","names":["TNT"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"TNT"},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"251","abbreviation":"TEX","displayName":"Texas Longhorns","shortDisplayName":"Texas"},"curatedRank":{"current":5}},{"homeAway":"away","team":{"id":"68","abbreviation":"BOIS","displayName":"Boise State Broncos","shortDisplayName":"Boise St"},"curatedRank":{"current":12}}]}]},{"id":"401874298","date":"2026-12-20T00:30Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874298/texas-tech-miami","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874298","date":"2026-12-20T00:30Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Sat, December 19th at 7:30 PM EST","shortDetail":"12/19 - 7:30 PM EST"}},"venue":{"id":"3948","fullName":"Hard Rock Stadium","address":{"city":"Miami Gardens","state":"FL","country":"USA"},"indoor":false},"notes":[{"type":"event","headline":"College Football Playoff First Round Game"}],"broadcasts":[{"market":"national","names":["TNT"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"TNT"},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"2390","abbreviation":"MIA","displayName":"Miami Hurricanes","shortDisplayName":"Miami"},"curatedRank":{"current":7}},{"homeAway":"away","team":{"id":"2641","abbreviation":"TTU","displayName":"Texas Tech Red Raiders","shortDisplayName":"Texas Tech"},"curatedRank":{"current":10}}]}]},{"id":"401874299","date":"2026-12-31T00:30Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874299/tbd-utah","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874299","date":"2026-12-31T00:30Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Wed, December 30th at 7:30 PM EST","shortDetail":"12/30 - 7:30 PM EST"}},"venue":{"id":"3970","fullName":"State Farm Stadium","address":{"city":"Glendale","state":"AZ","country":"USA"},"indoor":true},"notes":[{"type":"event","headline":"College Football Playoff Quarterfinal at the Vrbo Fiesta Bowl"}],"broadcasts":[{"market":"national","names":["TNT"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"TNT"},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"254","abbreviation":"UTAH","displayName":"Utah Utes","shortDisplayName":"Utah"},"curatedRank":{"current":2}},{"homeAway":"away","team":{"id":"-2","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}}]}]},{"id":"401874320","date":"2027-01-01T17:00Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874320/tbd-notre-dame","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874320","date":"2027-01-01T17:00Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Fri, January 1st at 12:00 PM EST","shortDetail":"1/1 - 12:00 PM EST"}},"venue":{"id":"3687","fullName":"AT&T Stadium","address":{"city":"Arlington","state":"TX","country":"USA"},"indoor":true},"notes":[{"type":"event","headline":"College Football Playoff Quarterfinal at the Goodyear Cotton Bowl Classic"}],"broadcasts":[{"market":"national","names":["TNT"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"TNT"},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"87","abbreviation":"ND","displayName":"Notre Dame Fighting Irish","shortDisplayName":"Notre Dame"},"curatedRank":{"current":3}},{"homeAway":"away","team":{"id":"-2","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}}]}]},{"id":"401874342","date":"2027-01-01T21:00Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874342/tbd-georgia","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874342","date":"2027-01-01T21:00Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Fri, January 1st at 4:00 PM EST","shortDetail":"1/1 - 4:00 PM EST"}},"venue":{"id":"5348","fullName":"Mercedes-Benz Stadium","address":{"city":"Atlanta","state":"GA","country":"USA"},"indoor":true},"notes":[{"type":"event","headline":"College Football Playoff Quarterfinal at the Chick-fil-A Peach Bowl"}],"broadcasts":[{"market":"national","names":["ABC","ESPN"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ABC","logo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default.png","darkLogo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default-dark.png"},"lang":"en","region":"us"},{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ESPN","logo":"https://a.espncdn.com/guid/335fd2d2-97b9-336b-81ee-573eb6bdcffc/logos/default.png","darkLogo":""},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"61","abbreviation":"UGA","displayName":"Georgia Bulldogs","shortDisplayName":"Georgia"},"curatedRank":{"current":1}},{"homeAway":"away","team":{"id":"-2","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}}]}]},{"id":"401874321","date":"2027-01-02T01:00Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874321/tbd-wake-forest","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874321","date":"2027-01-02T01:00Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Fri, January 1st at 8:00 PM EST","shortDetail":"1/1 - 8:00 PM EST"}},"venue":{"id":"1056","fullName":"Rose Bowl","address":{"city":"Pasadena","state":"CA","country":"USA"},"indoor":false},"notes":[{"type":"event","headline":"College Football Playoff Quarterfinal at the Rose Bowl Presented by Prudential"}],"broadcasts":[{"market":"national","names":["ESPN"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ESPN","logo":"https://a.espncdn.com/guid/335fd2d2-97b9-336b-81ee-573eb6bdcffc/logos/default.png","darkLogo":""},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"154","abbreviation":"WAKE","displayName":"Wake Forest Demon Deacons","shortDisplayName":"Wake Forest"},"curatedRank":{"current":4}},{"homeAway":"away","team":{"id":"-2","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}}]}]},{"id":"401874300","date":"2027-01-15T00:30Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874300/tbd-tbd","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874300","date":"2027-01-15T00:30Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Thu, January 14th at 7:30 PM EST","shortDetail":"1/14 - 7:30 PM EST"}},"venue":{"id":"3948","fullName":"Hard Rock Stadium","address":{"city":"Miami Gardens","state":"FL","country":"USA"},"indoor":false},"notes":[{"type":"event","headline":"College Football Playoff Semifinal at the Capital One Orange Bowl"}],"broadcasts":[{"market":"national","names":["TNT"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"TNT"},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"-1","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}},{"homeAway":"away","team":{"id":"-2","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}}]}]},{"id":"401874301","date":"2027-01-16T00:30Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874301/tbd-tbd","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874301","date":"2027-01-16T00:30Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Fri, January 15th at 7:30 PM EST","shortDetail":"1/15 - 7:30 PM EST"}},"venue":{"id":"3493","fullName":"Caesars Superdome","address":{"city":"New Orleans","state":"LA","country":"USA"},"indoor":true},"notes":[{"type":"event","headline":"College Football Playoff Semifinal at the Allstate Sugar Bowl"}],"broadcasts":[{"market":"national","names":["ABC","ESPN"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ABC","logo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default.png","darkLogo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default-dark.png"},"lang":"en","region":"us"},{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ESPN","logo":"https://a.espncdn.com/guid/335fd2d2-97b9-336b-81ee-573eb6bdcffc/logos/default.png","darkLogo":""},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"-1","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}},{"homeAway":"away","team":{"id":"-2","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}}]}]},{"id":"401874322","date":"2027-01-26T00:30Z","season":{"year":2026,"type":3,"slug":"post-season"},"week":{"number":1},"links":[{"language":"en-US","rel":["summary","desktop","event"],"href":"https://www.espn.com/college-football/game/_/gameId/401874322/tbd-tbd","text":"Gamecast","shortText":"Gamecast","isExternal":false,"isPremium":false}],"competitions":[{"id":"401874322","date":"2027-01-26T00:30Z","status":{"clock":0.0,"displayClock":"0:00","period":0,"type":{"id":"1","name":"STATUS_SCHEDULED","state":"pre","completed":false,"description":"Scheduled","detail":"Mon, January 25th at 7:30 PM EST","shortDetail":"1/25 - 7:30 PM EST"}},"venue":{"id":"6501","fullName":"Allegiant Stadium","address":{"city":"Las Vegas","state":"NV","country":"USA"},"indoor":true},"notes":[{"type":"event","headline":"College Football Playoff National Championship Presented by AT&T"}],"broadcasts":[{"market":"national","names":["ABC","ESPN"]}],"geoBroadcasts":[{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ABC","logo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default.png","darkLogo":"https://a.espncdn.com/guid/2acff74d-269f-36ac-96eb-9c66f8ba52ff/logos/default-dark.png"},"lang":"en","region":"us"},{"type":{"id":"1","shortName":"TV"},"market":{"id":"1","type":"National"},"media":{"shortName":"ESPN","logo":"https://a.espncdn.com/guid/335fd2d2-97b9-336b-81ee-573eb6bdcffc/logos/default.png","darkLogo":""},"lang":"en","region":"us"}],"competitors":[{"homeAway":"home","team":{"id":"-1","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}},{"homeAway":"away","team":{"id":"-2","abbreviation":"TBD","displayName":"TBD","shortDisplayName":"TBD"},"curatedRank":{"current":99}}]}]}];
const cfpDailyFeeds=new Map();
let cfpPartial=false;
const cfpPath='football/college-football';
function cfpActive(){return Date.now()>=Date.parse('2026-12-06T00:00:00-05:00')&&Date.now()<Date.parse('2027-01-29T00:00:00-05:00')}
function isCFP(e){return cfpSchedule.some(game=>String(game.id)===String(e.id))}
function cfpRound(e){
 const label=(comp(e)?.notes||[]).map(note=>note.headline||'').join(' ');
 return /National Championship/i.test(label)?3:/Semifinal/i.test(label)?2:/Quarterfinal/i.test(label)?1:0;
}
function cfpEvents(){
 const loaded=[...cfpDailyFeeds.values()].map(feed=>feed.payload);
 return mergeEvents([{events:cfpSchedule},...loaded]);
}
function cfpPlaceholder(e,c){
 const home=comp(e)?.competitors?.find(team=>team.homeAway==='home');
 const seed=cfpSeeds[home?.team?.id];
 if(cfpRound(e)===1)return {1:'Winner of 8 / 9',2:'Winner of 7 / 10',3:'Winner of 6 / 11',4:'Winner of 5 / 12'}[seed]||'First-round winner';
 return cfpRound(e)===2?'Quarterfinal winner':'Semifinal winner';
}
function cfpCard(e,events){
 const sides=(comp(e)?.competitors||[]).slice().sort((a,b)=>(a.homeAway==='home')-(b.homeAway==='home'));
 const rows=sides.map(c=>{
  const known=Number(c.team?.id)>0,seed=cfpSeeds[c.team?.id];
  const label=known?teamLink(c.team.shortDisplayName||c.team.displayName,cfpPath,c.team.id):esc(cfpPlaceholder(e,c));
  const ranking=seed?`<small class="rank" aria-label="CFP seed ${seed}">${seed}</small>`:'';
  return `<div class="minirow"><span>${ranking}${label}</span>${noSpoilers||!known?'':`<strong>${gameScore(e,c)}</strong>`}</div>`;
 }).join('');
 const headline=(comp(e)?.notes||[]).map(note=>note.headline||'').join(' ').replace(/^College Football Playoff (Quarterfinal|Semifinal) at the /,'').replace(/^College Football Playoff /,'');
 return `<article class="minigame"><div class="minimeta"><div class="ministatus">${gameHeading(e,cfpPath,'● ')}</div></div>${rows}<div class="details">${esc(headline)}${comp(e)?.venue?.fullName?' · '+esc(comp(e).venue.fullName):''}</div>${gameFooter(e,cfpPath,events)}</article>`;
}
function visibleCFPEvents(){return cfpEvents().filter(e=>!noSpoilers||((isFinal(e)||isLive(e))&&eventTime(e)<=Date.now()))}
function cfpMarkup(){
 const events=visibleCFPEvents();
 if(!cfpActive()||!events.length)return '';
 const names=['First Round','Quarterfinals','Semifinals','Championship'];
 const rounds=names.map((name,index)=>({name,index,events:events.filter(e=>cfpRound(e)===index).sort(chronological)}));
 if(!noSpoilers){
  // Keep the remaining bracket together, followed by the latest results.
  const order=round=>round.events.every(isFinal)?names.length*2-round.index:round.index;
  rounds.sort((a,b)=>order(a)-order(b));
 }

 const body=rounds.filter(round=>round.events.length).map(round=>`<div class="cfp-round"><h3>${round.name}</h3><div class="leaguegames">${round.events.map(e=>cfpCard(e,events)).join('')}</div></div>`).join('');
 const notice=cfpPartial?'<p class="details" role="status">Some playoff updates are unavailable. Retrying automatically.</p>':'';
 return `<section class="leagueboard cfp-panel" id="cfp-panel"><div class="leagueheading"><h2><a href="https://collegefootballplayoff.com/sports/2026/8/9/bracket" target="_blank" rel="noopener noreferrer">College Football Playoff</a></h2></div>${body}${notice}</section>`;
}
async function loadCFP(afterFavorites=Promise.resolve()){
 if(!cfpActive())return;
 await afterFavorites;
 const dates=[...new Set(cfpSchedule.map(e=>mlbDate(e).replace(/-/g,'')))];
 let failed=false;
 async function worker(){
  while(dates.length){
   const day=dates.shift(),cached=cfpDailyFeeds.get(day);
   const near=cfpSchedule.some(e=>mlbDate(e).replace(/-/g,'')===day&&Math.abs(eventTime(e)-Date.now())<86400000);
   const ttl=near?60000:3600000;
   if(cached&&Date.now()-cached.loaded<ttl)continue;
   try{
    const payload=await fetchJSON(`https://site.api.espn.com/apis/site/v2/sports/${cfpPath}/scoreboard?limit=200&dates=${day}`);
    if(!Array.isArray(payload.events))throw Error('Invalid playoff feed');
    const current=payload.events.filter(isCFP);
    const expected=cfpSchedule.filter(e=>mlbDate(e).replace(/-/g,'')===day).length;
    const partial=current.length<expected;
    if(partial)failed=true;
    const events=partial?mergeEvents([cached?.payload||{events:[]},{events:current}]):current;
    cfpDailyFeeds.set(day,{payload:{events},loaded:partial?0:Date.now()});
   }catch{failed=true}
   scheduleRender();
  }
 }
 await Promise.allSettled([worker(),worker(),worker()]);
 cfpPartial=failed;
 renderLeagues();
}

const leagues=[
 {name:'MLB',priority:6,path:'baseball/mlb',standings:'https://www.mlb.com/standings'},
 {name:'NCAAF Top 25',priority:4,path:'football/college-football',ranked:true,standings:'https://www.espn.com/college-football/standings'},
 {name:'NFL',priority:2,path:'football/nfl',standings:'https://www.espn.com/nfl/standings'},
 {name:'NCAAM Top 25',priority:5,path:'basketball/mens-college-basketball',ranked:true,rankedGroup:'50',windowDays:4,standings:'https://www.espn.com/mens-college-basketball/standings'},
 {name:'CFP',priority:1,path:cfpPath,playoff:true},
 {name:'Bowl Games',priority:3,path:cfpPath,bowls:true,standings:'https://www.espn.com/college-football/schedule/_/year/2026/seasontype/3'}
];
let leagueData=[],selectedLeague=-1;
function bowlName(e){
 const note=(comp(e)?.notes||[]).find(n=>/\bbowl\b|Frisco Football Classic/i.test(n.headline||''));
 return note?.headline||'';
}
function leagueEvents(i){
 const l=leagues[i];
 return (leagueData[i]?.events||[]).filter(e=>l.bowls?!!bowlName(e):l.path!==cfpPath||!isCFP(e)).filter(e=>!noSpoilers||((isFinal(e)||isLive(e))&&eventTime(e)<=Date.now())).filter(e=>!l.ranked||(comp(e)?.competitors||[]).some(c=>c.curatedRank?.current>=1&&c.curatedRank.current<=25));
}
// Last Saturday of August through the second Sunday of February, Eastern.
function footballSeason(){
 const parts=dateFormatter({timeZone:'America/New_York',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date());
 const part=k=>Number(parts.find(p=>p.type===k).value);
 const year=part('year'),month=part('month'),day=part('day');
 if(month===8)return day>=31-(new Date(Date.UTC(year,7,31)).getUTCDay()+1)%7;
 if(month===2)return day<=14-new Date(Date.UTC(year,1,14)).getUTCDay();
 return month>8||month===1;
}
function inLeagueRotation(l){
 // Keep the daily basketball feed available for favorite cards.
 if(l.path==='basketball/mens-college-basketball')return !footballSeason();
 if(l.playoff||l.bowls)return cfpActive();
 return !(l.ranked&&l.path===cfpPath&&cfpActive());
}
function leagueHidden(i){
 if(!inLeagueRotation(leagues[i]))return true;
 if(leagues[i]?.playoff)return !cfpMarkup();
 const d=leagueData[i];
 if(!d||d.loading||d.error||d.partial||d.stale||!Array.isArray(d.events))return false;
 if(leagues[i]?.path!=='baseball/mlb')return leagueEvents(i).length===0;
 const days=Object.values(d.dailyFeeds||{});
 return days.length===2&&days.every(day=>Array.isArray(day?.events)&&day.events.length===0)&&Array.isArray(d.events)&&d.events.length===0;
}
function orderedLeagues(){
 const eastern=dateFormatter({timeZone:'America/New_York',year:'numeric',month:'numeric',day:'numeric'});
 const today=eastern.format(new Date());
 function playsToday(e){
  const start=eventTime(e);
  return Number.isFinite(start)&&eastern.format(start)===today&&!['Canceled','Postponed'].includes(condition(e));
 }
 return leagues.map((league,index)=>({league,index})).filter(({league})=>inLeagueRotation(league)).map(item=>{
  const events=item.league.playoff?visibleCFPEvents():leagueEvents(item.index);
  return {...item,today:events.some(playsToday)};
 }).sort((a,b)=>Number(b.today)-Number(a.today)||a.league.priority-b.league.priority);
}
function leagueFilters(order=orderedLeagues()){
 if(selectedLeague!==-1&&leagueHidden(selectedLeague))selectedLeague=-1;
 const labels=[{label:'All leagues',index:-1},...order.map(({league,index})=>({label:league.name,index})).filter(item=>!leagueHidden(item.index))];
 setHTML('#league-filters',labels.map(({label,index})=>`<button type="button" class="${selectedLeague===index?'active':''}" data-league="${index}" aria-pressed="${selectedLeague===index}">${esc(label)}</button>`).join(''));
 document.querySelectorAll('#league-filters [data-league]').forEach(button=>button.onclick=()=>{
  selectedLeague=Number(button.dataset.league);
  renderLeagues();
 });
}
// ESPN scoreboard competitors provide overall records and a national curated rank.
function competitorRecord(c){
 if(noSpoilers)return '';
 const records=Array.isArray(c.records)?c.records:Array.isArray(c.record)?c.record:[];
 const overall=records.find(r=>/^(overall|total)$/i.test(r.type||r.name||''))||records.find(r=>r.summary||r.displayValue)||null;
 const summary=overall?.summary||overall?.displayValue||(typeof c.record==='string'?c.record:'');
 return typeof summary==='string'&&/^\d+-\d+(?:-\d+)?$/.test(summary.trim())?summary.trim():'';
}
const upcomingRecords=new Map();
function cardRecord(e,c,path){
 if(noSpoilers)return '';
 const supplied=competitorRecord(c);
 if(supplied||!isUpcoming(e))return supplied;
 return upcomingRecords.get(`${path}:${c.team?.id}:${e.season?.year}`)?.record||'';
}
async function loadUpcomingRecords(){
 const requests=new Map();
 teams.forEach((t,i)=>{
  const next=(data[i]?.events||[]).filter(e=>isUpcoming(e)&&eventTime(e)-Date.now()<=35*86400000).sort(chronological)[0];
  if(!next||!next.season?.year)return;
  (comp(next)?.competitors||[]).forEach(c=>{
   if(competitorRecord(c)||!c.team?.id)return;
   const key=`${t.path}:${c.team.id}:${next.season.year}`;
   if(Date.now()-(upcomingRecords.get(key)?.loaded||0)<3600000)return;
   requests.set(key,{path:t.path,id:c.team.id,season:next.season.year});
  });
 });
 await Promise.allSettled([...requests].map(async([key,t])=>{
  const index=teams.findIndex(team=>team.path===t.path&&team.id===String(t.id));
  const loaded=data[index];
  const schedule=loaded&&!loaded.partial&&!loaded.stale&&!loaded.error?loaded.seasonFeeds?.[2]:null;
  const feed=String(schedule?.team?.seasonSummary)===String(t.season)?schedule:await fetchJSON(`https://site.api.espn.com/apis/site/v2/sports/${t.path}/teams/${t.id}/schedule?seasontype=2&season=${encodeURIComponent(t.season)}`);
  if(String(feed.team?.seasonSummary)!==String(t.season))return;
  const record=competitorRecord({record:feed.team?.recordSummary});
  if(record)upcomingRecords.set(key,{record,loaded:Date.now()});
 }));
}
function competitorRank(c,l){
 if(!l.path.includes('college-football')&&!/^basketball\/(mens|womens)-college-basketball$/.test(l.path))return '';
 const n=Number(c.curatedRank?.current);
 return Number.isInteger(n)&&n>=1&&n<=25?`<small class="rank">${n}</small>`:'';
}
function nflCoverageLink(feed){
 const year=Number(feed?.season?.year),week=Number(feed?.week?.number);
 const regular=Number(feed?.season?.type)===2;
 const valid=regular&&Number.isInteger(year)&&year>=2000&&year<=2100&&Number.isInteger(week)&&week>=1&&week<=18;
 const href=valid?`https://506sports.com/nfl.php?yr=${year}&wk=${week}`:'https://506sports.com/nfl/';
 const label=valid?`NFL TV coverage · Week ${week} (506 Sports)`:'NFL TV coverage (506 Sports)';
 return `<p class="coverage-link"><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a></p>`;
}
function renderLeagues(){
 const order=orderedLeagues();
 leagueFilters(order);
 setHTML('#league-scores',order.map(({league:l,index:i})=>{
  if(leagueHidden(i)||(selectedLeague!==-1&&selectedLeague!==i))return '';
  if(l.playoff)return cfpMarkup();
  const d=leagueData[i];
  const events=leagueEvents(i);
  const cards=items=>items.map(e=>l.bowls&&isCFP(e)?cfpCard(e,events):`<article class="minigame"><div class="minimeta"><div class="ministatus ${isLive(e)&&!noSpoilers?'live':''}">${gameHeading(e,l.path,'● ')}</div></div>${(comp(e)?.competitors||[]).slice().sort((a,b)=>(a.homeAway==='home')-(b.homeAway==='home')).map(c=>`<div class="minirow"><span>${competitorRank(c,l)}${eloLabel(e,c,l.path)}${teamLink(c.team?.shortDisplayName||c.team?.displayName,l.path,c.team?.id)}${competitorRecord(c)?` <small class="minirecord">(${esc(competitorRecord(c))})</small>`:''}</span>${noSpoilers?'':`<strong>${gameScore(e,c)}</strong>`}</div>`).join('')}${l.bowls?`<div class="details">${esc(bowlName(e))}</div>`:''}${gameFooter(e,l.path,d.events)}</article>`).join('');
  let contents='';
  if(d?.error)contents='<p class="empty">Scores temporarily unavailable. Try Refresh.</p>';
  else if(!d)contents='<p class="empty">Loading scores…</p>';
  else if(!events.length)contents='<p class="empty">No games in this scoreboard window.</p>';
  else if(noSpoilers)contents=`<div class="leaguegames">${cards(events.slice().sort(chronological))}</div>`;
  else{
   const current=events.filter(e=>!isFinal(e)).sort((a,b)=>Number(isLive(b))-Number(isLive(a))||chronological(a,b));
   const completed=events.filter(isFinal).sort((a,b)=>Number.isFinite(eventTime(a))&&Number.isFinite(eventTime(b))?chronological(b,a):chronological(a,b));
   if(current.length)contents+=`<div class="leaguegames">${cards(current)}</div>`;
   if(completed.length)contents+=`<div class="league-completed"><h3 class="completed-heading">Completed games</h3><div class="leaguegames">${cards(completed)}</div></div>`;
  }
  return `<section class="leagueboard"><div class="leagueheading"><h2><a href="${esc(l.standings)}" target="_blank" rel="noopener noreferrer" title="View ${esc(l.name)} ${l.bowls?'schedule':'standings'} on ${l.path==='baseball/mlb'?'MLB.com':'ESPN'}">${esc(l.name)}</a></h2></div>${l.path==='football/nfl'?nflCoverageLink(d):''}${contents}${feedNotice(d)}</section>`;
 }).join(''));
}
function mergeEvents(feeds){return [...new Map(feeds.flatMap(d=>d.events||[]).map(e=>[e.id,e])).values()]}
function retainOnFailure(previous){return previous?.events?{...previous,error:false,partial:true,stale:true}:{error:true}}
async function loadLeagues(afterFavorites=Promise.resolve()){
 await Promise.allSettled(leagues.map(async(l,i)=>{
  if(l.playoff||(l.bowls&&!cfpActive()))return;
  const previous=leagueData[i];
  try{
   let url=`https://site.api.espn.com/apis/site/v2/sports/${l.path}/scoreboard?limit=200`;
   if(l.bowls){
    await afterFavorites;
    url+='&dates=2026&seasontype=3&week=1';
   }
   if(l.ranked)url+='&groups='+encodeURIComponent(l.rankedGroup||'80');
   if(l.group)url+='&groups='+encodeURIComponent(l.group);
   if(l.windowDays){
    const parts=dateFormatter({timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part=k=>parts.find(p=>p.type===k).value;
    const today=new Date(Date.UTC(Number(part('year')),Number(part('month'))-1,Number(part('day'))));
    const dates=[];
    for(let offset=-1;offset<=l.windowDays;offset++){const day=new Date(today);day.setUTCDate(day.getUTCDate()+offset);dates.push(day.toISOString().slice(0,10).replace(/-/g,''))}
    const todayDate=today.toISOString().slice(0,10).replace(/-/g,'');
    const todayResult=await Promise.allSettled([fetchJSON(url+'&dates='+todayDate)]);
    if(todayResult[0].status==='fulfilled'){
     const retained=(previous?.events||[]).filter(event=>mlbDate(event).replace(/-/g,'')!==todayDate);
     leagueData[i]={...previous,events:mergeEvents([{events:retained},todayResult[0].value]),loading:true};
     scheduleRender();
    }
    await afterFavorites;
    const results=await Promise.allSettled(dates.map(d=>d===todayDate?(todayResult[0].status==='fulfilled'?Promise.resolve(todayResult[0].value):Promise.reject(todayResult[0].reason)):fetchJSON(url+'&dates='+d)));
    const dailyFeeds={};
    results.forEach((r,j)=>{
     if(r.status==='fulfilled')dailyFeeds[dates[j]]=r.value;
     else if(previous?.dailyFeeds?.[dates[j]])dailyFeeds[dates[j]]=previous.dailyFeeds[dates[j]];
    });
    if(!Object.keys(dailyFeeds).length)throw Error('Feed unavailable');
    leagueData[i]={events:mergeEvents(Object.values(dailyFeeds)),dailyFeeds,partial:results.some(r=>r.status==='rejected')};
   }else if(l.name==='MLB'){
    const parts=dateFormatter({timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part=k=>parts.find(p=>p.type===k).value;
    // Subtract a calendar day, rather than 24 hours, to handle daylight saving changes.
    const today=new Date(Date.UTC(Number(part('year')),Number(part('month'))-1,Number(part('day'))));
    const yesterday=new Date(today);
    yesterday.setUTCDate(yesterday.getUTCDate()-1);
    const feedDate=d=>d.toISOString().slice(0,10).replace(/-/g,'');
    const dates=[feedDate(yesterday),feedDate(today)];
    const results=await Promise.allSettled(dates.map(d=>fetchJSON(url+'&dates='+d)));
    const dailyFeeds={};
    results.forEach((r,j)=>{
     if(r.status==='fulfilled')dailyFeeds[dates[j]]=r.value;
     else if(previous?.dailyFeeds?.[dates[j]])dailyFeeds[dates[j]]=previous.dailyFeeds[dates[j]];
    });
    if(!Object.keys(dailyFeeds).length)throw Error('Feed unavailable');
    leagueData[i]={events:mergeEvents(Object.values(dailyFeeds)),dailyFeeds,partial:results.some(r=>r.status==='rejected')};
   }else{
    leagueData[i]=await fetchJSON(url);
   }
  }catch{leagueData[i]=retainOnFailure(previous)}
  scheduleRender();
 }));
 renderLeagues();
}
async function loadTeam(t,i){
 const previous=data[i];
 try{
  const seasonTypes=[2,3];
  // Favorites without a league panel still need the scoreboard's live scores.
  const needsScoreboard=!leagues.some(l=>l.path===t.path);
  const requests=seasonTypes.map(seasonType=>fetchJSON(`https://site.api.espn.com/apis/site/v2/sports/${t.path}/teams/${t.id}/schedule?seasontype=${seasonType}`));
  if(needsScoreboard)requests.push(fetchJSON(`https://site.api.espn.com/apis/site/v2/sports/${t.path}/scoreboard?limit=200`));
  const results=await Promise.allSettled(requests);
  const seasonFeeds={};
  results.slice(0,2).forEach((r,j)=>{
   if(r.status==='fulfilled')seasonFeeds[seasonTypes[j]]=r.value;
   else if(previous?.seasonFeeds?.[seasonTypes[j]])seasonFeeds[seasonTypes[j]]=previous.seasonFeeds[seasonTypes[j]];
  });
  const scoreboard=needsScoreboard&&results[2].status==='fulfilled'?results[2].value:null;
  const current=(scoreboard?.events||[]).filter(e=>(comp(e)?.competitors||[]).some(c=>String(c.team?.id)===t.id));
  if(!Object.keys(seasonFeeds).length&&!current.length)throw Error('Feed unavailable');
  const events=new Map(mergeEvents(Object.values(seasonFeeds)).map(e=>[String(e.id),e]));
  current.forEach(e=>events.set(String(e.id),{...events.get(String(e.id)),...e}));
  // If the live feed fails, keep usable cached scores missing from the schedule.
  const scoreboardFailed=needsScoreboard&&results[2].status==='rejected';
  if(scoreboardFailed){
   const cached=new Map((previous?.events||[]).map(e=>[String(e.id),e]));
   events.forEach((e,id)=>{
    const prior=comp(cached.get(id))?.competitors||[];
    const competition=comp(e);
    if(!competition)return;
    const competitors=(competition.competitors||[]).map(c=>{
     const old=prior.find(other=>String(other.team?.id)===String(c.team?.id));
     return c.score==null&&old?.score!=null?{...c,score:old.score}:c;
    });
    events.set(id,{...e,competitions:[{...competition,competitors},...(e.competitions||[]).slice(1)]});
   });
  }
  data[i]={events:[...events.values()],seasonFeeds,partial:results.some(r=>r.status==='rejected')};
 }catch{data[i]=retainOnFailure(previous)}
 scheduleRender();
}

function syncTeamScores(){
 teams.forEach((t,i)=>{
  const feeds=leagueData.filter((feed,j)=>leagues[j].path===t.path&&feed&&!feed.error&&!feed.partial&&!feed.stale);
  const current=mergeEvents(feeds).filter(e=>(comp(e)?.competitors||[]).some(c=>String(c.team?.id)===t.id));
  if(!current.length)return;
  const previous=data[i];
  const events=new Map((previous?.events||[]).map(e=>[String(e.id),e]));
  current.forEach(e=>{
   const scheduled=events.get(String(e.id));
   events.set(String(e.id),{...scheduled,...e});
  });
  data[i]={...previous,events:[...events.values()],error:false,partial:!!(previous?.partial||previous?.error)};
 });
}
async function load(){
 if(busy)return;
 busy=true;
 refreshRequests=new Map();
 const refresh=document.querySelector('#refresh'),message=document.querySelector('#status');
 refresh.disabled=true;
 message.textContent='Updating scores…';
 try{
  updateToday();
  const favorites=teams.map(loadTeam);
  const results=await Promise.allSettled([loadLeagues(Promise.allSettled(favorites)),loadCFP(Promise.allSettled(favorites)),...favorites]);
  if(results.some(r=>r.status==='rejected'))throw Error('Unable to render scores');
  syncTeamScores();
  render();renderLeagues();
  await Promise.allSettled([loadMLBLinks(),loadNFLElo(),loadUpcomingRecords(),loadHighlights(),loadCompetitive()].map(async request=>{
   await request;
   scheduleRender();
  }));
  renderLeagues();
  render();
  updateEloDate();
  updateToday();
  const failed=[...data,...leagueData].filter(d=>d?.error||d?.partial||d?.stale).length;
  message.textContent=failed?`${failed} scoreboard${failed>1?'s':''} unavailable or out of date · retrying automatically`:`Updated ${time(new Date())}`;
 }catch{
  message.textContent='Unable to update scores. Retrying automatically.';
 }finally{
  refresh.disabled=false;
  refreshRequests=null;
  busy=false;
 }
}
document.querySelector('#competitive-options').hidden=!noSpoilers;
document.querySelector('#show-competitive').onchange=function(){showCompetitive=!!this.checked;render();renderLeagues()};
document.querySelector('#refresh').onclick=load;
render();leagueFilters();renderLeagues();load();setInterval(load,60000);
