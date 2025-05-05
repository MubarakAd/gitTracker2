import { exec } from 'child_process';
import { promisify } from 'util';

import { readDatabase, appendGitData } from '../utils/fileStore';

const execAsync = promisify(exec);
let interval: NodeJS.Timeout | null = null;

export async function pollRepositories() {
  const db = await readDatabase();
  const projects = db.projects;

  for (const [projectId, projectData] of Object.entries(projects)) {
    const [projectName, projectPath] = Object.values(projectData as { [key: string]: string }) as string[];

    const { stdout: branch } = await execAsync('git rev-parse --abbrev-ref HEAD', { cwd: projectPath });
    const { stdout: commit } = await execAsync('git log -1 --pretty=format:"%H|%s"', { cwd: projectPath });
    const { stdout: status } = await execAsync('git status --porcelain', { cwd: projectPath });
    const { stdout: diff } = await execAsync('git diff --shortstat', { cwd: projectPath });

    const [commitHash, commitMessage] = commit.split('|');
    const match = diff.match(/(\d+) files changed(?:, (\d+) insertions\(\+\))?(?:, (\d+) deletions\(-\))?/);
    const filesChanged = match ? parseInt(match[1]) : 0;
    const insertions = match && match[2] ? parseInt(match[2]) : 0;
    const deletions = match && match[3] ? parseInt(match[3]) : 0;

    const gitData = {
      "0": projectId,
      "1": projectName,
      "2": branch.trim(),
      "3": commitHash,
      "4": commitMessage,
      "5": status.trim().length > 0 ? "true" : "false",
      "6": insertions.toString(),
      "7": deletions.toString(),
      "8": filesChanged.toString(),
      "9": new Date().toISOString(),
    };

    await appendGitData(gitData);

  }
}

export function startPolling(intervalMs: number) {
  stopPolling();
  interval = setInterval(pollRepositories, intervalMs);
}

export function stopPolling() {
  if (interval) clearInterval(interval);
}