"""Report timing and suppress only recently covered native backups."""
import datetime as dt
import json
import os
import urllib.request
from zoneinfo import ZoneInfo

ET = ZoneInfo('America/New_York')
SLOTS = ('17:30', '21:00', '00:30', '03:30', '06:00')


def api(path):
    request = urllib.request.Request('https://api.github.com/repos/' + os.environ['GITHUB_REPOSITORY'] + '/actions/' + path,
        headers={'Authorization': 'Bearer ' + os.environ['GH_TOKEN']})
    with urllib.request.urlopen(request, timeout=8) as response:
        return json.load(response)


def slot_time(slot, created, external):
    local = created.astimezone(ET)
    candidate = dt.datetime.combine(local.date(), dt.time.fromisoformat(slot), ET)
    # Allow cron-job.org to dispatch a few seconds early.
    if candidate.timestamp() > local.timestamp() + (120 if external else 0):
        candidate -= dt.timedelta(days=1)
    return candidate


def covered(now):
    runs = api('workflows/pages.yml/runs?branch=main&event=workflow_dispatch&status=success&per_page=10')
    for run in runs['workflow_runs']:
        if run['display_title'] not in ['Scoreboard external ' + slot for slot in SLOTS]:
            continue
        if not 0 <= now.timestamp() - dt.datetime.fromisoformat(run['created_at'].replace('Z','+00:00')).timestamp() <= 5400:
            continue
        jobs = api('runs/' + str(run['id']) + '/jobs')['jobs']
        if any(step['name'] == 'Healthy external refresh' and step['conclusion'] == 'success'
               for job in jobs for step in job.get('steps', [])):
            print('Covered by external run', run['id'])
            return True
    return False


def main():
    now = dt.datetime.now(ET)
    event = os.environ['GITHUB_EVENT_NAME']
    slot = os.getenv('SLOT') if event == 'workflow_dispatch' else None
    external = slot in SLOTS
    if event == 'schedule':
        minute, hour = os.environ['CRON'].split()[:2]
        slot = f'{int(hour):02}:{int(minute):02}'
    elif not external:
        slot = None
    print('source=', 'external' if external else event, 'configured_ET=', slot or 'none', 'runner=', now.isoformat())
    try:
        run = api('runs/' + os.environ['GITHUB_RUN_ID'])
        print('created_UTC=', run['created_at'], 'workflow_start_UTC=', run['run_started_at'])
        if slot:
            created = dt.datetime.fromisoformat(run['created_at'].replace('Z','+00:00'))
            target = slot_time(slot, created, external)
            print('nominal_ET_estimate=', target.isoformat(), 'creation_delay_seconds=', int(created.timestamp()-target.timestamp()))
    except Exception:
        print('::warning::Timing metadata unavailable. Use Actions run details.')
    skip = False
    if event == 'schedule':
        try:
            skip = covered(now)
        except Exception:
            print('::warning::History unavailable. Running backup.')
    with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
        print('skip=' + str(skip).lower(), file=out)
    if skip:
        print('Highlights and deployment skipped: recent successful external refresh.')


if __name__ == '__main__':
    main()
