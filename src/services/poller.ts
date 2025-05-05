import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';

import { readDatabase, appendGitData, normalizePath } from '../utils/fileStore';

const execAsync = promisify(exec);
let interval: NodeJS.Timeout | null = null;

export async function pollRepositories() {
  try {
    const db = await readDatabase();
    const projects = db.projects;

    for (const [projectId, projectData] of Object.entries(projects)) {
      try {
        const [projectName, projectPath] = Object.values(projectData as { [key: string]: string }) as string[];
        const normalizedPath = normalizePath(projectPath);

        console.log(`Polling project: ${projectName} at ${normalizedPath}`);

        const { stdout: branch } = await execAsync('git rev-parse --abbrev-ref HEAD', { cwd: normalizedPath });
        const { stdout: commit } = await execAsync('git log -1 --pretty=format:"%H|%s"', { cwd: normalizedPath });
        const { stdout: status } = await execAsync('git status --porcelain', { cwd: normalizedPath });
        const { stdout: diff } = await execAsync('git diff --shortstat', { cwd: normalizedPath });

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
        console.log(`Polled project ${projectName} at ${new Date().toISOString()}`);
        console.log(gitData);
        await appendGitData(gitData);
      } catch (error) {
        console.error(`Error polling project ${projectId}:`, error);
      }
    }
  } catch (error) {
    console.error('Error in pollRepositories:', error);
  }
}

export function startPolling(intervalMs: number) {
  console.log(`Starting git polling every ${intervalMs}ms`);
  stopPolling();
  interval = setInterval(() => {
    pollRepositories().catch(error => {
      console.error('Error in polling:', error);
    });
  }, intervalMs);
}

export function stopPolling() {
  if (interval) {
    clearInterval(interval);
    interval = null;
    console.log('Stopped git polling');
  }
}