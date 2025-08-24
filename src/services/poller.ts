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
        const { name: projectName, path: projectPath } = projectData as { id: string; name: string; path: string };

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

        // 🔥 NEW: Extra metadata
        const gitUserName = await executeGitCommand('git config user.name', normalizedPath);
        const gitUserEmail = await executeGitCommand('git config user.email', normalizedPath);
        const commitAuthor = await executeGitCommand('git log -1 --pretty=format:"%an"', normalizedPath);
        const commitAuthorEmail = await executeGitCommand('git log -1 --pretty=format:"%ae"', normalizedPath);
        const commitDate = await executeGitCommand('git log -1 --pretty=format:"%cd"', normalizedPath);

        console.log('Git data collected:');
        console.log('Branch:', branch);
        console.log('Commit:', commit);
        console.log('Status:', status);
        console.log('Diff:', diff);
        console.log('Git User:', gitUserName, `<${gitUserEmail}>`);
        console.log('Commit Author:', commitAuthor, `<${commitAuthorEmail}>`);
        console.log('Commit Date:', commitDate);

        const [commitHash, commitMessage] = commit.split('|');
        const match = diff.match(/(\d+) files changed(?:, (\d+) insertions\(\+\))?(?:, (\d+) deletions\(-\))?/);
        const filesChanged = match ? parseInt(match[1]) : 0;
        const insertions = match && match[2] ? parseInt(match[2]) : 0;
        const deletions = match && match[3] ? parseInt(match[3]) : 0;
        console.log('filesChanged:', filesChanged);
        console.log('insertions:', insertions);
        console.log('deletions:', deletions);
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

          // 🔥 NEW FIELDS
          gitUserName,
          gitUserEmail,
          commitAuthor,
          commitAuthorEmail,
          commitDate,
        };
        
        console.log(`Polled project ${projectName} at ${new Date().toISOString()}`);
        console.log('Git data to be stored:', gitData);
        await updateGitData(projectId, gitData);

        (gitData);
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