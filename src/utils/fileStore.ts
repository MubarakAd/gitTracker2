import { promises as fs } from 'fs';
import path from 'path';

const dataFile = path.resolve(__dirname, '../../data/db.json');

export async function readDatabase() {
  try {
    const data = await fs.readFile(dataFile, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    return { idNum: 0, projectIdNum: 0, metadata: {}, projectMetadata: {}, projects: {}, data: {} };
  }
}

export async function writeDatabase(content: any) {
  await fs.writeFile(dataFile, JSON.stringify(content, null, 2));
}

export async function appendGitData(newEntry: any) {
  const db = await readDatabase();
  const newId = (++db.idNum).toString();
  db.data[newId] = newEntry;
  await writeDatabase(db);
}