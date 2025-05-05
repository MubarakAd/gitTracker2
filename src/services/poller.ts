import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';

import { readDatabase, appendGitData, normalizePath } from '../utils/fileStore';

const execAsync = promisify(exec);
let interval: NodeJS.Timeout | null = null;

async function executeGitCommand(command: string, cwd: string) {
  try {
    console.log(`Executing git command: ${command} in ${cwd}`);
    const { stdout, stderr } = await execAsync(command, { 
      cwd,
      shell: process.env.SHELL || '/bin/sh'  // Use system shell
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
        const [projectName, projectPath] = Object.values(projectData as { [key: string]: string }) as string[];
        const normalizedPath = normalizePath(projectPath);

        console.log(`\nPolling project: ${projectName} at ${normalizedPath}`);

        // Check if directory exists and is a git repository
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

        const branch = await executeGitCommand('git rev-parse --abbrev-ref HEAD', normalizedPath);
        const commit = await executeGitCommand('git log -1 --pretty=format:"%H|%s"', normalizedPath);
        const status = await executeGitCommand('git status --porcelain', normalizedPath);
        const diff = await executeGitCommand('git diff --shortstat', normalizedPath);

        console.log('Git data collected:');
        console.log('Branch:', branch);
        console.log('Commit:', commit);
        console.log('Status:', status);
        console.log('Diff:', diff);

        const [commitHash, commitMessage] = commit.split('|');
        const match = diff.match(/(\d+) files changed(?:, (\d+) insertions\(\+\))?(?:, (\d+) deletions\(-\))?/);
        const filesChanged = match ? parseInt(match[1]) : 0;
        const insertions = match && match[2] ? parseInt(match[2]) : 0;
        const deletions = match && match[3] ? parseInt(match[3]) : 0;

        const gitData = {
          "0": projectId,
          "1": projectName,
          "2": branch,
          "3": commitHash,
          "4": commitMessage,
          "5": status.length > 0 ? "true" : "false",
          "6": insertions.toString(),
          "7": deletions.toString(),
          "8": filesChanged.toString(),
          "9": new Date().toISOString(),
        };
        console.log(`Polled project ${projectName} at ${new Date().toISOString()}`);
        console.log('Git data to be stored:', gitData);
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