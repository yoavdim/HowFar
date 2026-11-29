// Safety net for the scheduled deploy. GitHub disables scheduled workflows in
// public repos after 60 days without repository activity, and a disabled
// workflow ignores workflow_dispatch. Twice a month (1st and 15th) this checks
// the last successful deploy; if it is over three days old, it re-enables the workflow (only
// when GitHub disabled it for inactivity, never when disabled by hand) and
// starts a run.

const REPO = 'yoavdim/HowFar';
const WORKFLOW = 'deploy.yml';
const BRANCH = 'master';
const STALE_MS = 3 * 24 * 60 * 60 * 1000;

async function github(env, method, path, body) {
    const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${env.GITHUB_TOKEN}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'HowFar-keepalive',
        },
        body: body && JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path || '/'}: HTTP ${res.status} ${text}`);
    return text ? JSON.parse(text) : null;
}

export default {
    async scheduled(controller, env) {
        const { workflow_runs: [last] = [] } = await github(env, 'GET', '/runs?status=success&per_page=1');
        if (Date.now() - Date.parse(last?.created_at) < STALE_MS) {
            console.log(`Last successful deploy ${last.created_at}; nothing to do`);
            return;
        }

        const { state } = await github(env, 'GET', '');
        if (state === 'disabled_inactivity') {
            await github(env, 'PUT', '/enable');
            console.log('Re-enabled the workflow after GitHub disabled it for inactivity');
        } else if (state !== 'active') {
            console.log(`Workflow is ${state}; leaving it alone`);
            return;
        }

        await github(env, 'POST', '/dispatches', { ref: BRANCH });
        console.log(`Last successful deploy ${last?.created_at || 'never'}; started a new run`);
    },
};
