import { SubtitleSegment, ArabicDialect } from '../types';

export interface ProjectBackupState {
  id: string; // Hash or key based on videoName + sizeInBytes
  videoName: string;
  videoFileSize?: number; // Size in bytes for exact 100% video identity matching
  videoDuration?: number;
  lastUpdated: number;
  segments: SubtitleSegment[];
  transcriptionMode: 'full' | 'segment' | 'live';
  selectedRange?: { start: number; end: number };
  sourceLanguage?: string;
  customSourceLanguage?: string;
  targetLanguage?: string;
  customTargetLanguage?: string;
  targetDialect?: ArabicDialect;
  notes?: string;
}

const DB_NAME = 'translatar_projects_db';
const STORE_NAME = 'projects_store';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e: IDBVersionChangeEvent) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Creates a unique identifier based on video name + size in bytes (معرف المشروع الذكي: اسم الملف + حجمه بالبايت)
 */
export function getProjectStorageKey(videoName: string, fileSize?: number, duration?: number): string {
  const cleanName = (videoName || 'untitled_project').trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF_-]/g, '_');
  if (fileSize && fileSize > 0) {
    return `proj_${cleanName}_sz${fileSize}`;
  }
  const durTag = duration ? Math.round(duration) : 'nodur';
  return `proj_${cleanName}_dur${durTag}`;
}

/**
 * Save or auto-update project session state in IndexedDB
 */
export async function saveProjectToStorage(project: ProjectBackupState): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(project);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Auto-save skipped:', err);
  }
}

/**
 * Retrieve a saved project session by ID
 */
export async function loadProjectFromStorage(id: string): Promise<ProjectBackupState | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Load failed:', err);
    return null;
  }
}

/**
 * Find any previous backup by video name and exact file size (when available)
 */
export async function findLatestProjectForVideo(
  videoName: string,
  fileSize?: number,
  duration?: number
): Promise<ProjectBackupState | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all: ProjectBackupState[] = req.result || [];
        const normalizedTargetName = videoName.trim().toLowerCase();
        const matches = all.filter((p) => {
          if (!p.segments || p.segments.length === 0) return false;
          if (p.videoName.trim().toLowerCase() !== normalizedTargetName) return false;
          if (fileSize && fileSize > 0) {
            if (p.videoFileSize && p.videoFileSize > 0) {
              return p.videoFileSize === fileSize;
            }
            // Legacy/URL record without videoFileSize: only match if duration closely matches
            if (duration && duration > 0 && p.videoDuration && p.videoDuration > 0) {
              return Math.abs(p.videoDuration - duration) <= 2;
            }
            return false;
          }
          if (duration && duration > 0 && p.videoDuration && p.videoDuration > 0) {
            return Math.abs(p.videoDuration - duration) <= 2;
          }
          return true;
        });
        if (matches.length === 0) {
          resolve(null);
          return;
        }
        // Return latest updated project
        matches.sort((a, b) => b.lastUpdated - a.lastUpdated);
        resolve(matches[0]);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Query failed:', err);
    return null;
  }
}

/**
 * Retrieve ALL saved project backups from IndexedDB
 */
export async function getAllSavedProjectsFromStorage(): Promise<ProjectBackupState[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all: ProjectBackupState[] = req.result || [];
        all.sort((a, b) => b.lastUpdated - a.lastUpdated);
        resolve(all);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] getAll failed:', err);
    return [];
  }
}

/**
 * Remove saved session from IndexedDB
 */
export async function deleteProjectFromStorage(id: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Delete failed:', err);
  }
}

/**
 * Clear ALL saved projects from IndexedDB
 */
export async function clearAllProjectsFromStorage(): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Clear failed:', err);
  }
}

/**
 * Export project draft to a downloadable .translatar JSON file
 */
export function exportProjectToFile(project: ProjectBackupState) {
  const fileData = JSON.stringify(project, null, 2);
  const blob = new Blob([fileData], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName = (project.videoName || 'project')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_');
  
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}_draft.translatar`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Parse an imported .translatar JSON project file
 */
export function parseProjectFile(fileContent: string): ProjectBackupState {
  const parsed = JSON.parse(fileContent);
  if (!parsed || !Array.isArray(parsed.segments)) {
    throw new Error('الملف غير صالح أو لا يحتوي على بنية مشروع TranslatAR صحيحة.');
  }
  return parsed as ProjectBackupState;
}
