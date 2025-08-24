import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';

import { readDatabase, updateGitData, normalizePath } from '../utils/fileStore';

const execAsync = promisify(exec);
let interval: NodeJS.Timeout | null = null;

async function executeGitCommand(command: string, cwd: string) {
  try {
    console.log(`Executing git command: ${command} in ${cwd}`);
    const { stdout, stderr } = await execAsync(command, { 
      cwd,
      shell: '/bin/bash'
    });
    if (stderr) {
      console.error(`Git command stderr: ${stderr}`);
    }
    console.log(`Git command stdout: ${stdout}`);
    return stdout.trim();
  } catch (error) {
    console.error(`Error executing git command '${command}' in ${cwd}:`, error);
    return '';
  }
}

export async function pollRepositories() {
  try {
    const db = await readDatabase();
    const projects = db.projects;

    for (const [projectId, projectData] of Object.entries(projects)) {
      try {
        const { name: projectName, path: projectPath } = projectData as {
          id: string;
          name: string;
          path: string;
        };
        const normalizedPath = normalizePath(projectPath);

        console.log(`\nPolling project: ${projectName} at ${normalizedPath}`);

        // Ensure it's a git repo
        try {
          const isGitRepo = await executeGitCommand('git rev-parse --is-inside-work-tree', normalizedPath);
          if (!isGitRepo) {
            console.error(`Directory ${normalizedPath} is not a git repository`);
            continue;
          }
        } catch (error) {
          console.error(`Error checking git repository: ${error}`);
          continue;
        }

        // Existing metadata
        const branch = await executeGitCommand('git rev-parse --abbrev-ref HEAD', normalizedPath);
        const commit = await executeGitCommand('git log -1 --pretty=format:"%H|%s"', normalizedPath);
        const status = await executeGitCommand('git status --porcelain', normalizedPath);
        const diff = await executeGitCommand('git diff --shortstat', normalizedPath);

        const gitUserName = await executeGitCommand('git config user.name', normalizedPath);
        const gitUserEmail = await executeGitCommand('git config user.email', normalizedPath);
        const commitAuthor = await executeGitCommand('git log -1 --pretty=format:"%an"', normalizedPath);
        const commitAuthorEmail = await executeGitCommand('git log -1 --pretty=format:"%ae"', normalizedPath);
        const commitDate = await executeGitCommand('git log -1 --pretty=format:"%cd"', normalizedPath);

        // 🔥 New: total commits
        const totalCommits = await executeGitCommand('git rev-list --count HEAD', normalizedPath);

        // 🔥 New: contributors
        const contributorsRaw = await executeGitCommand('git shortlog -sne --all', normalizedPath);
        const contributors = contributorsRaw.split('\n').map(line => {
          const match = line.trim().match(/^(\d+)\s+(.+)\s+<(.+)>$/);
          if (!match) return null;
          return {
            commits: parseInt(match[1]),
            name: match[2],
            email: match[3],
          };
        }).filter(Boolean);

        // 🔥 New: tracker uptime
        const trackerUptime = getTrackerUptime();

        // Parse commit
        const [commitHash, commitMessage] = commit.split('|');
        const match = diff.match(/(\d+) files changed(?:, (\d+) insertions\(\+\))?(?:, (\d+) deletions\(-\))?/);
        const filesChanged = match ? parseInt(match[1]) : 0;
        const insertions = match && match[2] ? parseInt(match[2]) : 0;
        const deletions = match && match[3] ? parseInt(match[3]) : 0;

        const gitData = {
          projectId,
          name: projectName,
          branch,
          commit: commitHash,
          message: commitMessage,
          isDirty: status.length > 0,
          inserted: insertions,
          deleted: deletions,
          changed: filesChanged,
          timeStamp: new Date().toISOString(),
          gitUserName,
          gitUserEmail,
          commitAuthor,
          commitAuthorEmail,
          commitDate,
          totalCommits: parseInt(totalCommits),
          contributors,
          trackerUptime,
        };

        console.log(`Polled project ${projectName} at ${new Date().toISOString()}`);
        console.log('Git data to be stored:', gitData);

        await updateGitData(projectId, gitData);

      } catch (error) {
        console.error(`Error polling project ${projectId}:`, error);
      }
    }
  } catch (error) {
    console.error('Error in pollRepositories:', error);
  }
}


let trackerStartTime: Date | null = null;

export function startPolling(intervalMs: number) {
  console.log(`Starting git polling every ${intervalMs}ms`);
  stopPolling();

  if (!trackerStartTime) {
    trackerStartTime = new Date();
  }

  interval = setInterval(() => {
    pollRepositories().catch(error => {
      console.error('Error in polling:', error);
    });
  }, intervalMs);
}
export function getTrackerUptime(): string {
  if (!trackerStartTime) return "Tracker not started yet";
  const diffMs = new Date().getTime() - trackerStartTime.getTime();
  const hours = (diffMs / (1000 * 60 * 60)).toFixed(2); // elapsed hours
  return `${hours} hours`;
}

export function stopPolling() {
  if (interval) {
    clearInterval(interval);
    interval = null;
    console.log('Stopped git polling');
  }
}