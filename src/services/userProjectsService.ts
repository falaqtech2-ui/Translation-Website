import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ArabicDialect, SubtitleSegment } from '../types';
import {
  getAllSavedProjectsFromStorage,
  ProjectBackupState,
  saveProjectToStorage,
} from '../utils/projectStorage';

const MAX_CLOUD_SEGMENTS = 2500;

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function toCloudProjectId(localId: string): string {
  const safeInput = localId || 'untitled_project';
  return `p_${fnv1aHex(safeInput)}_${fnv1aHex(`${safeInput}:v2`)}`;
}

function sanitizeSegmentForCloud(seg: SubtitleSegment, index: number): Record<string, unknown> {
  const clean: Record<string, unknown> = {
    id: String(seg.id || `seg_${index}`).slice(0, 128),
    start: Number.isFinite(seg.start) ? Number(seg.start) : 0,
    end: Number.isFinite(seg.end) ? Number(seg.end) : 0,
    sourceText: String(seg.sourceText || '').slice(0, 2000),
    arabicText: String(seg.arabicText || '').slice(0, 2000),
    sourceLang: String(seg.sourceLang || 'auto').slice(0, 40),
  };

  if (typeof seg.dialect === 'string' && seg.dialect) {
    clean.dialect = seg.dialect.slice(0, 80);
  }
  if (typeof seg.confidence === 'number' && Number.isFinite(seg.confidence)) {
    clean.confidence = seg.confidence;
  }
  if (typeof seg.chunkIndex === 'number' && Number.isFinite(seg.chunkIndex)) {
    clean.chunkIndex = Math.max(0, Math.floor(seg.chunkIndex));
  }
  if (typeof seg.speakerId === 'string' && seg.speakerId) {
    clean.speakerId = seg.speakerId.slice(0, 64);
  }
  if (seg.speakerType) {
    clean.speakerType = seg.speakerType;
  }
  if (typeof seg.speakerTone === 'string' && seg.speakerTone) {
    clean.speakerTone = seg.speakerTone.slice(0, 64);
  }
  if (typeof seg.speakerName === 'string' && seg.speakerName) {
    clean.speakerName = seg.speakerName.slice(0, 80);
  }
  if (seg.voiceName) {
    clean.voiceName = seg.voiceName;
  }
  if (typeof seg.isSimultaneous === 'boolean') {
    clean.isSimultaneous = seg.isSimultaneous;
  }
  if (typeof seg.isHidden === 'boolean') {
    clean.isHidden = seg.isHidden;
  }

  return clean;
}

function buildCloudPayload(userId: string, project: ProjectBackupState) {
  const boundedSegments = (project.segments || [])
    .slice(0, MAX_CLOUD_SEGMENTS)
    .map((seg, idx) => sanitizeSegmentForCloud(seg, idx));

  const durationNum =
    typeof project.videoDuration === 'number' && Number.isFinite(project.videoDuration)
      ? Math.max(0, Math.min(86400, project.videoDuration))
      : 0;

  const fileSizeInt =
    typeof project.videoFileSize === 'number' && Number.isFinite(project.videoFileSize)
      ? Math.max(0, Math.floor(project.videoFileSize))
      : 0;

  const mode =
    project.transcriptionMode === 'segment' || project.transcriptionMode === 'live'
      ? project.transcriptionMode
      : 'full';

  return {
    userId,
    localId: String(project.id).slice(0, 240),
    videoName: String(project.videoName || 'فيديو مترجم').slice(0, 240),
    videoFileSize: fileSizeInt,
    videoDuration: durationNum,
    transcriptionMode: mode,
    sourceLanguage: String(project.sourceLanguage || 'auto').slice(0, 40),
    customSourceLanguage: String(project.customSourceLanguage || '').slice(0, 80),
    targetLanguage: String(project.targetLanguage || 'ar').slice(0, 40),
    customTargetLanguage: String(project.customTargetLanguage || '').slice(0, 80),
    targetDialect: String(project.targetDialect || 'msa').slice(0, 40),
    segments: boundedSegments,
    segmentsCount: boundedSegments.length,
    lastUpdatedMs: Math.max(0, Math.floor(project.lastUpdated || Date.now())),
  };
}

export async function upsertCloudProject(
  userId: string,
  project: ProjectBackupState
): Promise<void> {
  if (!userId || !project?.id || !project.segments || project.segments.length === 0) return;

  const cloudId = toCloudProjectId(project.id);
  const docPath = `users/${userId}/projects/${cloudId}`;
  const docRef = doc(db, 'users', userId, 'projects', cloudId);
  const payload = buildCloudPayload(userId, project);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const {
        videoName,
        videoFileSize,
        videoDuration,
        transcriptionMode,
        sourceLanguage,
        customSourceLanguage,
        targetLanguage,
        customTargetLanguage,
        targetDialect,
        segments,
        segmentsCount,
        lastUpdatedMs,
      } = payload;

      await updateDoc(docRef, {
        videoName,
        videoFileSize,
        videoDuration,
        transcriptionMode,
        sourceLanguage,
        customSourceLanguage,
        targetLanguage,
        customTargetLanguage,
        targetDialect,
        segments,
        segmentsCount,
        lastUpdatedMs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function listCloudProjects(userId: string): Promise<ProjectBackupState[]> {
  if (!userId) return [];
  const colPath = `users/${userId}/projects`;
  try {
    const q = query(collection(db, 'users', userId, 'projects'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: typeof data.localId === 'string' && data.localId ? data.localId : d.id,
        videoName: String(data.videoName || 'فيديو مترجم'),
        videoFileSize: typeof data.videoFileSize === 'number' && data.videoFileSize > 0 ? data.videoFileSize : undefined,
        videoDuration: typeof data.videoDuration === 'number' && data.videoDuration > 0 ? data.videoDuration : undefined,
        lastUpdated: typeof data.lastUpdatedMs === 'number' ? data.lastUpdatedMs : Date.now(),
        segments: Array.isArray(data.segments) ? (data.segments as SubtitleSegment[]) : [],
        transcriptionMode:
          data.transcriptionMode === 'segment' || data.transcriptionMode === 'live'
            ? data.transcriptionMode
            : 'full',
        sourceLanguage: typeof data.sourceLanguage === 'string' ? data.sourceLanguage : 'auto',
        customSourceLanguage: typeof data.customSourceLanguage === 'string' ? data.customSourceLanguage : '',
        targetLanguage: typeof data.targetLanguage === 'string' ? data.targetLanguage : 'ar',
        customTargetLanguage: typeof data.customTargetLanguage === 'string' ? data.customTargetLanguage : '',
        targetDialect: (typeof data.targetDialect === 'string' ? data.targetDialect : 'msa') as ArabicDialect,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudProject(userId: string, localId: string): Promise<void> {
  if (!userId || !localId) return;
  const cloudId = toCloudProjectId(localId);
  const docPath = `users/${userId}/projects/${cloudId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'projects', cloudId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncProjectsWithCloud(userId: string): Promise<{
  uploadedCount: number;
  downloadedCount: number;
  cloudTotal: number;
}> {
  if (!userId) {
    return { uploadedCount: 0, downloadedCount: 0, cloudTotal: 0 };
  }

  const [localProjects, cloudProjects] = await Promise.all([
    getAllSavedProjectsFromStorage(),
    listCloudProjects(userId),
  ]);

  const localMap = new Map<string, ProjectBackupState>();
  for (const p of localProjects) {
    localMap.set(p.id, p);
  }

  const cloudMap = new Map<string, ProjectBackupState>();
  for (const p of cloudProjects) {
    cloudMap.set(p.id, p);
  }

  let uploadedCount = 0;
  let downloadedCount = 0;

  // Upload guest/local projects that are new or newer than cloud
  for (const local of localProjects) {
    if (!local.segments || local.segments.length === 0) continue;
    const remote = cloudMap.get(local.id);
    if (!remote || local.lastUpdated > remote.lastUpdated + 2000) {
      await upsertCloudProject(userId, local);
      cloudMap.set(local.id, local);
      uploadedCount += 1;
    }
  }

  // Pull cloud projects that are missing locally or newer than local
  for (const remote of cloudProjects) {
    if (!remote.segments || remote.segments.length === 0) continue;
    const local = localMap.get(remote.id);
    if (!local || remote.lastUpdated > local.lastUpdated + 2000) {
      // Preserve any cached local audioBase64 if matching segment IDs exist
      let mergedSegments = remote.segments;
      if (local && local.segments.length > 0) {
        const audioMap = new Map<string, string>();
        for (const s of local.segments) {
          if (s.audioBase64) audioMap.set(s.id, s.audioBase64);
        }
        if (audioMap.size > 0) {
          mergedSegments = remote.segments.map((s) =>
            audioMap.has(s.id) ? { ...s, audioBase64: audioMap.get(s.id) } : s
          );
        }
      }
      await saveProjectToStorage({
        ...remote,
        segments: mergedSegments,
      });
      downloadedCount += 1;
    }
  }

  return {
    uploadedCount,
    downloadedCount,
    cloudTotal: cloudMap.size,
  };
}
