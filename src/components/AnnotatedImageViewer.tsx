import { useState } from 'react';
import { AlertTriangle, Camera, Eye, EyeOff, Film, Upload } from 'lucide-react';
import type { MediaAnalysis } from '../types/rescue.ts';

interface AnnotatedImageViewerProps {
  media: MediaAnalysis;
}

const BOX_COLORS: Record<string, string> = {
  person: '#DB2777',
  vehicle: '#0284C7',
  building: '#D97706',
  damaged_structure: '#DC2626',
  debris_obstruction: '#B91C1C',
  floodwater: '#0369A1',
  road_blockage: '#EA580C',
  smoke_fire: '#EA580C',
};

const FRIENDLY_CLASS_LABELS: Record<string, string> = {
  person: 'Person (Needs verification)',
  vehicle: 'Vehicle',
  building: 'Building',
  damaged_structure: 'Damaged Building / Wall',
  debris_obstruction: 'Blocked Path / Debris',
  floodwater: 'Floodwater',
  road_blockage: 'Road Blockage',
  smoke_fire: 'Smoke / Fire',
};

const FRIENDLY_DAMAGE_LABELS: Record<string, string> = {
  low: 'Light visible damage',
  moderate: 'Moderate visible damage',
  severe: 'Heavy / Severe visible damage',
  requires_manual_assessment: 'Needs a person to inspect in person',
};

export function AnnotatedImageViewer({ media }: AnnotatedImageViewerProps) {
  const [showBoxes, setShowBoxes] = useState(true);
  const [showTechTable, setShowTechTable] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const georefLabel =
    media.georefStatus === 'verified_georef'
      ? 'Verified map location'
      : media.georefStatus === 'approximate'
      ? 'Approximate camera area'
      : 'No map location attached';

  return (
    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5">
        <div>
          <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Photo Review: {media.filename}
          </h4>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {media.mediaType === 'video_frame' ? 'Snapshot from Video' : 'Uploaded Photo'} ·{' '}
            {georefLabel}
            {media.isDemo ? ' · Sample Demo Image' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBoxes((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
        >
          {showBoxes ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {showBoxes ? 'Hide Highlights' : 'Show Highlights'}
        </button>
      </div>

      <div className="relative bg-zinc-950">
        {!imgFailed ? (
          <img
            src={media.filePath}
            alt={`Disaster photo ${media.filename}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="block w-full max-h-[380px] object-contain mx-auto"
          />
        ) : (
          <div className="flex h-56 flex-col items-center justify-center gap-2 bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400">
            <Camera className="h-7 w-7" />
            <span className="text-xs">Photo preview could not load ({media.filename})</span>
          </div>
        )}

        {showBoxes && !imgFailed && media.detections.length > 0 && (
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {media.detections.map((det, idx) => {
              const [ymin, xmin, ymax, xmax] = det.boundingBox;
              const width = Math.max(10, xmax - xmin);
              const height = Math.max(10, ymax - ymin);
              const color = BOX_COLORS[det.objectClass] ?? '#38BDF8';
              const labelText = FRIENDLY_CLASS_LABELS[det.objectClass] ?? det.objectClass;
              return (
                <g key={`${det.objectClass}-${idx}`}>
                  <rect
                    x={xmin}
                    y={ymin}
                    width={width}
                    height={height}
                    fill="none"
                    stroke={color}
                    strokeWidth="4"
                  />
                  <rect
                    x={xmin}
                    y={Math.max(0, ymin - 26)}
                    width={Math.min(340, Math.max(130, labelText.length * 10 + 50))}
                    height="24"
                    fill="#14161A"
                    fillOpacity="0.92"
                  />
                  <text
                    x={xmin + 6}
                    y={Math.max(18, ymin - 8)}
                    fill={color}
                    fontSize="15"
                    fontFamily="DM Sans, sans-serif"
                    fontWeight="600"
                  >
                    {labelText} ({(det.confidence * 100).toFixed(0)}%)
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {media.aiError && (
        <div className="flex items-start gap-2 border-t border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-5 py-3 text-xs text-red-800 dark:text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
          <div>
            <div className="font-semibold">Could Not Finish Photo Check</div>
            <div className="mt-0.5">{media.aiError}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800 text-xs">
        <div className="p-4 sm:p-5">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
            What the Photo Shows
          </div>
          <p className="mt-1.5 leading-relaxed text-zinc-600 dark:text-zinc-300">
            {media.damageSummary}
          </p>
          <div className="mt-2.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
            Estimated Level: {FRIENDLY_DAMAGE_LABELS[media.damageLevel] ?? media.damageLevel} · Always
            confirm building safety with an on-site engineer.
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
            Where This Photo Was Taken
          </div>
          <div className="mt-1.5 space-y-1 text-zinc-600 dark:text-zinc-400">
            <div>
              Map Coordinates:{' '}
              <span className="font-mono text-zinc-900 dark:text-zinc-200">
                {media.gnssLat !== null && media.gnssLng !== null
                  ? `${media.gnssLat.toFixed(4)}, ${media.gnssLng.toFixed(4)}`
                  : 'Not provided (not pinned on map)'}
              </span>
            </div>
            <div>Camera View: {media.cameraOrientation ?? 'Standard photo'}</div>
            <div className="text-[11px] text-zinc-500">
              Note: This is the camera&apos;s location, not the exact spot of every person or car
              seen inside the photo.
            </div>
          </div>
        </div>
      </div>

      {media.detections.length > 0 && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 px-5 py-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              Spotted in Photo ({media.detections.length} items)
            </span>
            <button
              type="button"
              onClick={() => setShowTechTable((v) => !v)}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              {showTechTable ? 'Hide Box Numbers' : 'Show Technical Box Numbers'}
            </button>
          </div>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800">
            {media.detections.map((d, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {FRIENDLY_CLASS_LABELS[d.objectClass] ?? d.objectClass}
                  </span>
                  <span className="ml-2 text-zinc-600 dark:text-zinc-400">{d.note}</span>
                  {showTechTable && (
                    <span className="ml-2 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                      [{d.boundingBox.join(', ')}]
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                  {(d.confidence * 100).toFixed(0)}% sure
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface MediaUploadFormProps {
  incidentId: string;
  canUpload: boolean;
  onUploadComplete: () => Promise<void>;
  token: string | null;
}

export function MediaUploadForm({
  incidentId,
  canUpload,
  onUploadComplete,
  token,
}: MediaUploadFormProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<'image' | 'video_frame'>('image');
  const [gnssLat, setGnssLat] = useState('10.1076');
  const [gnssLng, setGnssLng] = useState('76.3516');
  const [orientation, setOrientation] = useState('Facing East-Southeast from above');
  const [georefMethod, setGeorefMethod] = useState<'approximate' | 'verified_calibrated'>(
    'approximate'
  );
  const [runDetection, setRunDetection] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleFileChange = async (file: File | null) => {
    setError(null);
    setStatusMsg(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (file.type === 'video/mp4' || file.name.toLowerCase().endsWith('.mp4')) {
      setStatusMsg('Grabbing a clear picture from your video...');
      try {
        const extracted = await extractMp4Frame(file);
        setSelectedFile(extracted);
        setMediaType('video_frame');
        setStatusMsg(`Video snapshot (${extracted.name}) is ready to check.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not read that MP4 video.');
      }
      return;
    }

    setMediaType('image');
    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a photo (JPG/PNG) or video (MP4) first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('incidentId', incidentId);
      fd.append('mediaType', mediaType);
      if (gnssLat.trim()) fd.append('gnssLat', gnssLat.trim());
      if (gnssLng.trim()) fd.append('gnssLng', gnssLng.trim());
      if (orientation.trim()) fd.append('cameraOrientation', orientation.trim());
      fd.append('georefMethod', georefMethod);
      fd.append('runDetection', String(runDetection));

      const res = await fetch('/api/media/upload', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      const json = (await res.json()) as { error?: string; aiError?: string; id?: string };
      if (!res.ok) {
        throw new Error(json.error || `Upload failed (${res.status})`);
      }
      if (json.aiError) {
        setError(`Saved photo ${json.id}, but AI check had an issue: ${json.aiError}`);
      } else {
        setStatusMsg(`Photo ${json.id} uploaded and checked.`);
      }
      setSelectedFile(null);
      await onUploadComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Upload a Disaster Photo or Video
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Upload a phone photo, drone picture, or MP4 video to spot damage and blocked roads.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
        >
          {showAdvanced ? 'Hide Drone GPS Options' : 'Add Drone GPS Details (Optional)'}
        </button>
      </div>

      {!canUpload && (
        <div className="border-y border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          Sign in as a Coordinator or Rescue Team member (or click &ldquo;Coord&rdquo; in the
          sidebar) to upload and scan new photos.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
          <span>Choose Photo or Video (JPG, PNG, or MP4)</span>
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.mp4,image/jpeg,image/png,video/mp4"
            onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 file:mr-3 file:rounded file:border-0 file:bg-zinc-100 dark:file:bg-zinc-800 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-zinc-700 dark:file:text-zinc-200"
          />
        </label>

        <label className="flex items-center gap-2 self-end pb-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={runDetection}
            onChange={(e) => setRunDetection(e.target.checked)}
            className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
          />
          <span>Automatically scan photo for people, cars &amp; damage</span>
        </label>
      </div>

      {showAdvanced && (
        <div className="grid grid-cols-1 gap-3 border-t border-zinc-200 dark:border-zinc-800 pt-3.5 md:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
            <span>Camera Latitude</span>
            <input
              type="text"
              value={gnssLat}
              onChange={(e) => setGnssLat(e.target.value)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-1.5 font-mono text-xs text-zinc-900 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
            <span>Camera Longitude</span>
            <input
              type="text"
              value={gnssLng}
              onChange={(e) => setGnssLng(e.target.value)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-1.5 font-mono text-xs text-zinc-900 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
            <span>Location Accuracy Type</span>
            <select
              value={georefMethod}
              onChange={(e) =>
                setGeorefMethod(e.target.value as 'approximate' | 'verified_calibrated')
              }
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
            >
              <option value="approximate">Approximate camera area (Standard Drone GPS)</option>
              <option value="verified_calibrated">Exact calibrated map match</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
            <span>Camera Angle / Notes</span>
            <input
              type="text"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
            />
          </label>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-800 dark:text-red-200">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 dark:border-zinc-800 pt-3">
        <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <Film className="h-3.5 w-3.5" />
          MP4 videos automatically pull a clear snapshot before scanning.
        </span>
        <button
          type="submit"
          disabled={!canUpload || submitting}
          className="inline-flex items-center gap-2 rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-xs font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5" />
          {submitting ? 'Scanning Photo...' : 'Upload & Check Photo'}
        </button>
      </div>
    </form>
  );
}

async function extractMp4Frame(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const url = URL.createObjectURL(file);
    video.src = url;

    video.onloadeddata = () => {
      video.currentTime = Math.min(1, video.duration ? video.duration / 2 : 0);
    };

    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Could not process video snapshot in browser.'));
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (!blob) {
            reject(new Error('Could not save video snapshot.'));
            return;
          }
          resolve(
            new File([blob], `${file.name.replace(/\.mp4$/i, '')}-frame.jpg`, {
              type: 'image/jpeg',
            })
          );
        },
        'image/jpeg',
        0.9
      );
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not open that MP4 video file.'));
    };
  });
}
