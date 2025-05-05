import { promises as fs } from 'fs';
import path from 'path';

const dataFile = path.resolve(__dirname, '../../data/db.json');

export async function readDatabase() {
  try {
    const data = await fs.readFile(dataFile, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading database:', error);
    return { 
      idNum: 0, 
      projectIdNum: 0, 
      metadata: {}, 
      projectMetadata: {}, 
      projects: {}, 
      data: {} 
    };
  }
}

export async function writeDatabase(content: any) {
  try {
    await fs.writeFile(dataFile, JSON.stringify(content, null, 2));
  } catch (error) {
    console.error('Error writing to database:', error);
    throw error;
  }
}

export async function appendGitData(newEntry: any) {
  try {
    const db = await readDatabase();
    const newId = (++db.idNum).toString();
    db.data[newId] = newEntry;
    await writeDatabase(db);
  } catch (error) {
    console.error('Error appending git data:', error);
    throw error;
  }
}

export function normalizePath(projectPath: string): string {
  return path.normalize(projectPath);
}