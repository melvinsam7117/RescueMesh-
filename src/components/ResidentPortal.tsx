import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crosshair,
  MapPin,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { DisasterType, SosReport } from '../types/rescue.ts';
import { DisasterMap } from './DisasterMap.tsx';

const OFFLINE_QUEUE_KEY = 'rescue_mesh_offline_sos_queue';

interface QueuedSosDraft {
  localId: string;
  disasterType: DisasterType;
  latitude: number | null;
  longitude: number | null;
  locationAccuracyM: number | null;
  locationSource: string;
  message: string;
  safetyCheckin: boolean;
  language: string;
  consentGiven: boolean;
  queueState: 'pending' | 'submitted' | 'failed';
  serverReportId?: string;
  errorReason?: string;
  createdAt: string;
}

const TRANSLATIONS: Record<
  string,
  {
    heading: string;
    emergencyBanner: string;
    submitSos: string;
    imSafe: string;
    consentLabel: string;
    shareLocation: string;
    manualPin: string;
  }
> = {
  en: {
    heading: 'Ask for Help or Let Others Know You Are Safe',
    emergencyBanner:
      'In an immediate life-threatening emergency in India, call 112 right away. Rescue Mesh helps organize community help and does not replace official 112 services.',
    submitSos: 'Send Help Request (SOS)',
    imSafe: 'I Am Safe (Safety Check-In)',
    consentLabel: 'Yes, share my location with authorised rescue coordinators.',
    shareLocation: 'Find My Current Location',
    manualPin: 'Tap on Map to Pick Location',
  },
  hi: {
    heading: 'मदद मांगें या अपनी सुरक्षा की सूचना दें',
    emergencyBanner:
      'भारत में तत्काल जीवन-संकट के लिए अभी 112 पर कॉल करें। Rescue Mesh आधिकारिक 112 सेवाओं का विकल्प नहीं है।',
    submitSos: 'मदद का अनुरोध (SOS) भेजें',
    imSafe: 'मैं सुरक्षित हूँ (चेक-इन)',
    consentLabel: 'हाँ, अधिकृत बचाव समन्वयकों के साथ मेरा स्थान साझा करें।',
    shareLocation: 'मेरा वर्तमान स्थान खोजें',
    manualPin: 'मानचित्र पर टैप करके स्थान चुनें',
  },
  ml: {
    heading: 'സഹായം അഭ്യർത്ഥിക്കുക അല്ലെങ്കിൽ നിങ്ങൾ സുരക്ഷിതനാണെന്ന് അറിയിക്കുക',
    emergencyBanner:
      'ഇന്ത്യയിലെ അടിയന്തര സഹായത്തിന് ഉടൻ 112-ൽ വിളിക്കുക. Rescue Mesh ഔദ്യോഗിക 112 സേവനങ്ങൾക്ക് പകരമല്ല.',
    submitSos: 'സഹായ അഭ്യർത്ഥന (SOS) അയയ്ക്കുക',
    imSafe: 'ഞാൻ സുരക്ഷിതനാണ് (ചെക്ക്-ഇൻ)',
    consentLabel: 'അംഗീകൃത രക്ഷാപ്രവർത്തകരുമായി എന്റെ ലൊക്കേഷൻ പങ്കിടാൻ സമ്മതിക്കുന്നു.',
    shareLocation: 'എന്റെ ഇപ്പോഴത്തെ സ്ഥലം കണ്ടെത്തുക',
    manualPin: 'മാപ്പിൽ തൊട്ട് സ്ഥലം തിരഞ്ഞെടുക്കുക',
  },
  ta: {
    heading: 'உதவி கேட்கவும் அல்லது நீங்கள் பாதுகாப்பாக இருப்பதைத் தெரிவிக்கவும்',
    emergencyBanner:
      'இந்தியாவில் உடனடி அவசர உதவிக்கு 112-ஐ அழைக்கவும். Rescue Mesh அதிகாரப்பூர்வ 112 சேவைகளுக்கு மாற்றல்ல.',
    submitSos: 'உதவி கோரிக்கை (SOS) அனுப்பு',
    imSafe: 'நான் பாதுகாப்பாக உள்ளேன்',
    consentLabel: 'அங்கீகரிக்கப்பட்ட மீட்பு ஒருங்கிணைப்பாளர்களுடன் என் இடத்தைப் பகிர சம்மதிக்கிறேன்.',
    shareLocation: 'என் தற்போதைய இடத்தைக் கண்டறி',
    manualPin: 'வரைபடத்தில் தொட்டு இடத்தைத் தேர்ந்தெடுக்கவும்',
  },
};

interface ResidentPortalProps {
  sosReports: SosReport[];
  canVerify: boolean;
  token: string | null;
  onRefresh: () => Promise<void>;
}

export function ResidentPortal({
  sosReports,
  canVerify,
  token,
  onRefresh,
}: ResidentPortalProps) {
  const [language, setLanguage] = useState<'en' | 'hi' | 'ml' | 'ta'>('en');
  const t = TRANSLATIONS[language];

  const [disasterType, setDisasterType] = useState<DisasterType>('flood');
  const [message, setMessage] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [consentGiven, setConsentGiven] = useState(false);

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [locationSource, setLocationSource] = useState<string>('Not set yet');
  const [geoTimestamp, setGeoTimestamp] = useState<string | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [manualMode, setManualMode] = useState(false);

  const [simulateOffline, setSimulateOffline] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const [offlineQueue, setOfflineQueue] = useState<QueuedSosDraft[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as QueuedSosDraft[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(offlineQueue));
    } catch {
      // Ignore storage quota errors
    }
  }, [offlineQueue]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const requestBrowserLocation = () => {
    setGeoError(null);
    if (!consentGiven) {
      setGeoError('Please tick the permission box first so we are allowed to read your location.');
      return;
    }
    if (!navigator.geolocation) {
      setGeoError('Your browser does not share location automatically. Tap on the map below instead.');
      setManualMode(true);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setAccuracyM(Math.round(pos.coords.accuracy));
        setLocationSource('Browser Location (GPS / Wi-Fi / Mobile Network — not GPS-only)');
        setGeoTimestamp(new Date(pos.timestamp).toISOString());
        setManualMode(false);
      },
      (err) => {
        setGeoError(
          `Could not get automatic location (${err.message}). No problem — tap on the map below to place your pin.`
        );
        setManualMode(true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleManualPick = (lat: number, lng: number) => {
    setCoords({ lat, lng });
    setAccuracyM(null);
    setLocationSource('Manual Map Pin (Accuracy unknown)');
    setGeoTimestamp(new Date().toISOString());
    setGeoError(null);
  };

  const sendSosPayload = async (safetyCheckin: boolean) => {
    setSubmitBanner(null);
    if (coords && !consentGiven) {
      setSubmitBanner({
        type: 'error',
        text: 'Please tick the permission box to share your map location.',
      });
      return;
    }

    const effectivelyOffline = simulateOffline || !isOnline;
    if (effectivelyOffline) {
      const draft: QueuedSosDraft = {
        localId: `DRAFT-${Date.now().toString().slice(-5)}`,
        disasterType,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
        locationAccuracyM: accuracyM,
        locationSource,
        message: message.trim() || (safetyCheckin ? 'Marked safe.' : 'Help requested.'),
        safetyCheckin,
        language,
        consentGiven,
        queueState: 'pending',
        createdAt: new Date().toISOString(),
      };
      setOfflineQueue((prev) => [draft, ...prev]);
      setSubmitBanner({
        type: 'warning',
        text: `No internet right now — saved safely on this device (${draft.localId}). It is NOT delivered yet until you tap "Send Saved Reports" when back online.`,
      });
      setMessage('');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('disasterType', disasterType);
      if (coords) {
        fd.append('latitude', String(coords.lat));
        fd.append('longitude', String(coords.lng));
      }
      if (accuracyM !== null) {
        fd.append('locationAccuracyM', String(accuracyM));
      }
      fd.append('locationSource', locationSource);
      fd.append('message', message.trim());
      fd.append('safetyCheckin', String(safetyCheckin));
      fd.append('consentGiven', String(consentGiven));
      fd.append('language', language);
      if (imageFile && !safetyCheckin) {
        fd.append('image', imageFile);
      }

      const res = await fetch('/api/sos', { method: 'POST', body: fd });
      const data = (await res.json()) as {
        id?: string;
        status?: string;
        duplicateOf?: string | null;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Server could not accept report (${res.status})`);
      }

      setSubmitBanner({
        type: 'success',
        text: `Received by Rescue Mesh! Reference ID: ${data.id}${
          data.duplicateOf
            ? ` (Note: another report was already sent nearby — ${data.duplicateOf})`
            : ''
        }.`,
      });
      setMessage('');
      setImageFile(null);
      await onRefresh();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Connection failed';
      const failedDraft: QueuedSosDraft = {
        localId: `DRAFT-${Date.now().toString().slice(-5)}`,
        disasterType,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
        locationAccuracyM: accuracyM,
        locationSource,
        message: message.trim() || 'Help requested.',
        safetyCheckin,
        language,
        consentGiven,
        queueState: 'failed',
        errorReason: errMsg,
        createdAt: new Date().toISOString(),
      };
      setOfflineQueue((prev) => [failedDraft, ...prev]);
      setSubmitBanner({
        type: 'error',
        text: `Could not send (${errMsg}). Saved in your retry list on the right.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const syncOfflineQueue = async () => {
    if (simulateOffline || !isOnline) {
      setSubmitBanner({
        type: 'warning',
        text: 'Still offline — turn off "Practice Offline Mode" or reconnect to internet first.',
      });
      return;
    }

    const updated = [...offlineQueue];
    for (let i = 0; i < updated.length; i++) {
      const item = updated[i];
      if (item.queueState === 'submitted') continue;
      try {
        const res = await fetch('/api/sos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        const data = (await res.json()) as { id?: string; error?: string };
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        updated[i] = { ...item, queueState: 'submitted', serverReportId: data.id };
      } catch (err) {
        updated[i] = {
          ...item,
          queueState: 'failed',
          errorReason: err instanceof Error ? err.message : 'Sync failed',
        };
      }
    }
    setOfflineQueue(updated);
    await onRefresh();
  };

  const handleVerifySos = async (
    id: string,
    status: 'verified' | 'duplicate' | 'requires_verification'
  ) => {
    if (!token) return;
    await fetch(`/api/sos/${id}/verify`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    await onRefresh();
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Emergency 112 Header Notice */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/20 px-5 py-4">
        <div className="max-w-2xl">
          <h2 className="font-display text-base font-semibold text-red-950 dark:text-red-100">
            {t.heading}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-red-900/80 dark:text-red-200/85">
            {t.emergencyBanner}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="tel:112"
            className="inline-flex items-center gap-2 rounded-md bg-red-700 hover:bg-red-800 px-3.5 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Call 112 Now
          </a>
          <select
            aria-label="Choose your language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'ml' | 'ta')}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#14161A] px-2.5 py-2 text-xs text-zinc-900 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="ml">മലയാളം (Malayalam)</option>
            <option value="ta">தமிழ் (Tamil)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Structured 3-Step Request Document */}
        <div className="lg:col-span-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] divide-y divide-zinc-200 dark:divide-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Easy 3-Step Help Request
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={simulateOffline}
                onChange={(e) => setSimulateOffline(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-600"
              />
              <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>Practice Offline Mode</span>
            </label>
          </div>

          <div className="p-5 space-y-3">
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              1. What kind of emergency is it?
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
                <span>Situation Type</span>
                <select
                  value={disasterType}
                  onChange={(e) => setDisasterType(e.target.value as DisasterType)}
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
                >
                  <option value="flood">Flood / Rising Water</option>
                  <option value="landslide">Landslide / Mudslide</option>
                  <option value="earthquake">Earthquake / Building Damage</option>
                  <option value="cyclone">Cyclone / Storm Damage</option>
                  <option value="wildfire">Wildfire / Heavy Smoke</option>
                  <option value="drought">Severe Water Shortage</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
                <span>Add a Photo (Optional)</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-2.5 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 file:mr-2 file:rounded file:border-0 file:bg-zinc-100 dark:file:bg-zinc-800 file:px-2 file:py-0.5 file:text-xs file:font-medium file:text-zinc-700 dark:file:text-zinc-200"
                />
              </label>
            </div>
          </div>

          <div className="p-5 space-y-3">
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              2. Where are you? (Only shared with your permission)
            </div>
            <label className="flex items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
              />
              <span>{t.consentLabel}</span>
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={requestBrowserLocation}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                <Crosshair className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                {t.shareLocation}
              </button>
              <button
                type="button"
                onClick={() => setManualMode((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                <MapPin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                {t.manualPin}
              </button>
            </div>

            {geoError && (
              <div className="rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                {geoError}
              </div>
            )}

            <div className="text-xs text-zinc-700 dark:text-zinc-300 space-y-0.5 pt-1">
              <div>
                Selected Spot:{' '}
                <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                  {coords ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}` : 'Not chosen yet'}
                </span>
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Accuracy: {accuracyM !== null ? `Within about ${accuracyM} meters` : 'Unknown'} ·{' '}
                {locationSource}
                {geoTimestamp ? ` · ${new Date(geoTimestamp).toLocaleTimeString()}` : ''}
              </div>
            </div>

            {manualMode && (
              <DisasterMap
                incidents={[]}
                sosReports={[]}
                mediaAnalyses={[]}
                blockedRoads={[]}
                hospitals={[]}
                shelters={[]}
                rescueTeams={[]}
                pickMode={true}
                pickedCoords={coords}
                onPickCoords={handleManualPick}
                compact={true}
              />
            )}
          </div>

          <div className="p-5 space-y-3">
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              3. Tell us what you need &amp; send
            </div>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Example: Water on ground floor, 3 people including an elderly person needing medicine..."
              className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] p-2.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
            />

            {submitBanner && (
              <div
                className={`rounded-md border px-3 py-2 text-xs ${
                  submitBanner.type === 'success'
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                    : submitBanner.type === 'warning'
                    ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200'
                }`}
              >
                {submitBanner.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void sendSosPayload(false)}
                className="inline-flex items-center gap-2 rounded-md bg-red-700 hover:bg-red-800 px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Sending...' : t.submitSos}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void sendSosPayload(true)}
                className="inline-flex items-center gap-2 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                {t.imSafe}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Offline Queue + Incoming Reports Feed */}
        <div className="lg:col-span-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] divide-y divide-zinc-200 dark:divide-zinc-800">
          <div className="p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Saved on Device (If Internet Drops)
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Reports stay pending until our server confirms delivery.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void syncOfflineQueue()}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Send Saved ({offlineQueue.filter((q) => q.queueState !== 'submitted').length})
              </button>
            </div>

            {offlineQueue.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">
                No waiting reports on this device. Toggle &ldquo;Practice Offline Mode&rdquo; on
                the left to test how offline saving works.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800">
                {offlineQueue.map((item) => (
                  <div
                    key={item.localId}
                    className="flex items-start justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <div className="font-medium text-zinc-900 dark:text-zinc-200">
                        {item.localId} · {item.disasterType}
                      </div>
                      <div className="mt-0.5 text-zinc-600 dark:text-zinc-400">{item.message}</div>
                      {item.errorReason && (
                        <div className="mt-1 text-red-600 dark:text-red-400">{item.errorReason}</div>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                        item.queueState === 'submitted'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.queueState === 'failed'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.queueState === 'submitted' ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Delivered ({item.serverReportId})
                        </>
                      ) : item.queueState === 'failed' ? (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Could not send
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5" />
                          Waiting for internet
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Incoming Community Reports
              </h3>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {canVerify ? 'Coordinator View' : 'Privacy Protected'}
              </span>
            </div>

            <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800 max-h-[420px] overflow-y-auto pr-1">
              {sosReports.map((sos) => (
                <div key={sos.id} className="flex flex-col gap-1.5 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
                      {sos.id} · {sos.disasterType}
                      {sos.safetyCheckin ? ' · Safe Check-In' : ''}
                      {sos.isDemo ? ' · Sample Data' : ''}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        sos.status === 'verified'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : sos.status === 'duplicate'
                          ? 'text-zinc-500 dark:text-zinc-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {sos.status === 'verified'
                        ? 'Confirmed by Coordinator'
                        : sos.status === 'duplicate'
                        ? 'Repeated Nearby Report'
                        : 'Needs Verification'}
                    </span>
                  </div>
                  <p className="text-zinc-700 dark:text-zinc-300">{sos.message}</p>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {sos.latitude !== null && sos.longitude !== null
                      ? `Location: ${sos.latitude.toFixed(4)}, ${sos.longitude.toFixed(4)} (${
                          sos.locationAccuracyM !== null
                            ? `±${sos.locationAccuracyM}m`
                            : 'Accuracy unknown'
                        })`
                      : 'Private location hidden from public view'}{' '}
                    · {sos.locationSource}
                  </div>
                  {canVerify && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleVerifySos(sos.id, 'verified')}
                        className="rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                      >
                        Confirm Report
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVerifySos(sos.id, 'duplicate')}
                        className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                      >
                        Mark Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVerifySos(sos.id, 'requires_verification')}
                        className="rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                      >
                        Double-Check Needed
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
