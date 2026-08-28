import React, { useState, useRef, useEffect } from 'react';
import { Player, ApiKeySettings, AIProvider } from '../types';
import { POSITIONS } from '../constants';
import { Camera, X, CheckCircle2, AlertTriangle, Loader2, UserPlus, ImagePlus, FileText, Sparkles, Key, RefreshCw, ChevronRight, Wand2, ShieldAlert } from 'lucide-react';

interface DetectedEntry {
  name: string;
  number: string;
}

interface DetectedOnField extends DetectedEntry {
  position: string;
}

interface LineupImportResult {
  onField: DetectedOnField[];
  interchange: DetectedEntry[];
  unplaced: DetectedEntry[];
}

interface MatchRow {
  key: string;
  section: 'onField' | 'interchange' | 'unplaced';
  position: string; // '' for interchange/unplaced
  detectedName: string;
  detectedNumber: string;
  matchedPlayerId: string | null;
}

interface LineupPhotoImportProps {
  players: Player[];
  onUpdatePlayers: (players: Player[]) => void;
  onUpdateLineup: (lineup: Record<string, string>) => void;
  apiKeys?: ApiKeySettings;
  onUpdateApiKeys?: (keys: ApiKeySettings) => void;
  isDebugEnabled?: boolean;
  onClose: () => void;
}

const ON_FIELD_POSITION_CODES = POSITIONS.map(([code]) => code);

function humanizeLineupError(errorMsg: any, detailsMsg: any, provider: AIProvider): { title: string; details: string; isKeyIssue: boolean } {
  const combined = `${typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg || '')} ${typeof detailsMsg === 'string' ? detailsMsg : JSON.stringify(detailsMsg || '')}`;
  const lower = combined.toLowerCase();

  let pLabel = 'OpenRouter';
  if (provider === 'gemini') {
    pLabel = 'Google Gemini';
  } else if (provider === 'claude') {
    pLabel = 'Anthropic Claude';
  } else if (provider === 'openrouter') {
    pLabel = 'OpenRouter';
  } else if (lower.includes('generativelanguage.googleapis.com')) {
    pLabel = 'Google Gemini';
  } else if (lower.includes('api.anthropic.com')) {
    pLabel = 'Anthropic Claude';
  } else {
    pLabel = 'OpenRouter';
  }

  if (
    lower.includes('api key') ||
    lower.includes('api_key') ||
    lower.includes('generativelanguage.googleapis.com') ||
    lower.includes('invalid_argument') ||
    lower.includes('unauthenticated') ||
    lower.includes('invalid x-api-key') ||
    lower.includes('incorrect api key') ||
    lower.includes('user not found') ||
    (lower.includes('400') && lower.includes('key')) ||
    (lower.includes('401') && lower.includes('key'))
  ) {
    return {
      title: `${pLabel} API Key Invalid or Missing`,
      details: `Your ${pLabel} API key is missing or was not recognized. You can enter a valid key below, switch vision engines, or paste team sheet text directly with zero keys required.`,
      isKeyIssue: true,
    };
  }

  if (lower.includes('credit') || lower.includes('402') || lower.includes('balance is too low')) {
    return {
      title: `${pLabel} Account Credit Balance Required (402)`,
      details: `Your ${pLabel} account balance is empty. You can top up your account, enter a valid key below, or use the free text paste tab.`,
      isKeyIssue: true,
    };
  }

  return {
    title: typeof errorMsg === 'string' && errorMsg.length < 80 ? errorMsg : 'Lineup Scan Error',
    details: typeof detailsMsg === 'string' && detailsMsg.length > 0 && !detailsMsg.startsWith('{') ? detailsMsg : 'Could not extract player positions from the photo. Please ensure good lighting and clear player tags.',
    isKeyIssue: false,
  };
}

function findMatch(players: Player[], name: string, number: string): Player | null {
  const num = number.trim();
  if (num) {
    const byNumber = players.find((p) => p.number.trim() === num);
    if (byNumber) return byNumber;
  }
  const n = name.trim().toLowerCase();
  if (!n) return null;
  const byNick = players.find((p) => p.nick.trim().toLowerCase() === n);
  if (byNick) return byNick;
  const byFullName = players.find((p) => p.name.trim().toLowerCase() === n);
  if (byFullName) return byFullName;
  const byFirstName = players.find((p) => p.name.trim().toLowerCase().split(/\s+/)[0] === n);
  if (byFirstName) return byFirstName;
  const byContains = players.find((p) => p.name.trim().toLowerCase().includes(n) || n.includes(p.name.trim().toLowerCase()));
  return byContains || null;
}

/**
 * Resizes and compresses raw photos (e.g. 12MP-48MP iPhone camera shots, HEIC format, large JPEGs)
 * down to max 1600px dimension and converts to lightweight JPEG base64 string.
 * This prevents HTTP 413 Payload Too Large errors, iOS Safari memory crashes, and network timeouts.
 */
async function compressAndResizeImage(
  file: File,
  maxDimension: number = 1600,
  quality: number = 0.85
): Promise<{ dataUrl: string; mimeType: string; originalSizeKb: number; compressedSizeKb: number }> {
  const originalSizeKb = Math.round(file.size / 1024);

  return new Promise((resolve) => {
    let objectUrl = '';
    try {
      objectUrl = URL.createObjectURL(file);
    } catch (e) {
      fallbackReadFile(file, resolve);
      return;
    }

    const img = new Image();

    const cleanup = () => {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch (e) {
          // ignore
        }
      }
    };

    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D context unavailable');
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const mimeType = 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, quality);
        cleanup();

        const compressedSizeKb = Math.round((dataUrl.length * 3) / 4 / 1024);
        resolve({
          dataUrl,
          mimeType,
          originalSizeKb,
          compressedSizeKb,
        });
      } catch (err) {
        cleanup();
        fallbackReadFile(file, resolve);
      }
    };

    img.onerror = () => {
      cleanup();
      fallbackReadFile(file, resolve);
    };

    img.src = objectUrl;
  });
}

function fallbackReadFile(
  file: File,
  resolve: (res: { dataUrl: string; mimeType: string; originalSizeKb: number; compressedSizeKb: number }) => void
) {
  const originalSizeKb = Math.round(file.size / 1024);
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    const compressedSizeKb = Math.round((dataUrl.length * 3) / 4 / 1024);
    resolve({
      dataUrl,
      mimeType: file.type || 'image/jpeg',
      originalSizeKb,
      compressedSizeKb,
    });
  };
  reader.onerror = () => {
    resolve({
      dataUrl: '',
      mimeType: 'image/jpeg',
      originalSizeKb,
      compressedSizeKb: 0,
    });
  };
  reader.readAsDataURL(file);
}

export default function LineupPhotoImport({
  players,
  onUpdatePlayers,
  onUpdateLineup,
  apiKeys,
  onUpdateApiKeys,
  isDebugEnabled,
  onClose,
}: LineupPhotoImportProps) {
  const [activeTab, setActiveTab] = useState<'photo' | 'text'>('photo');
  const [step, setStep] = useState<'upload' | 'processing' | 'review'>('upload');
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [isAuthError, setIsAuthError] = useState(false);
  const [inlineApiKeyInput, setInlineApiKeyInput] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [rows, setRows] = useState<MatchRow[]>([]);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);
  const [rawText, setRawText] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('openrouter');

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);
  const lastImageBase64Ref = useRef<{ dataUrl: string; mimeType: string } | null>(null);

  const logTrace = (msg: string) => {
    const ts = new Date().toISOString().slice(11, 23);
    setDebugLogs((prev) => [...prev, `[${ts}] [CLIENT] ${msg}`]);
  };

  const processLineupResponse = (data: any) => {
    const result: LineupImportResult = data.lineup || { onField: [], interchange: [], unplaced: [] };
    const onFieldList = Array.isArray(result.onField) ? result.onField : [];
    const interchangeList = Array.isArray(result.interchange) ? result.interchange : [];
    const unplacedList = Array.isArray(result.unplaced) ? result.unplaced : [];

    logTrace(`Parsed result: ${onFieldList.length} on-field, ${interchangeList.length} interchange, ${unplacedList.length} unplaced.`);
    const newRows: MatchRow[] = [];

    onFieldList.forEach((entry, i) => {
      const match = findMatch(players, entry.name, entry.number);
      logTrace(`Match "${entry.name}" #${entry.number} (${entry.position}) -> ${match ? `${match.name} (roster id ${match.id})` : 'NO MATCH'}`);
      newRows.push({
        key: `onfield-${i}`,
        section: 'onField',
        position: entry.position,
        detectedName: entry.name,
        detectedNumber: entry.number,
        matchedPlayerId: match?.id || null,
      });
    });

    interchangeList.forEach((entry, i) => {
      const match = findMatch(players, entry.name, entry.number);
      logTrace(`Match "${entry.name}" #${entry.number} (interchange) -> ${match ? `${match.name} (roster id ${match.id})` : 'NO MATCH'}`);
      newRows.push({
        key: `interchange-${i}`,
        section: 'interchange',
        position: '',
        detectedName: entry.name,
        detectedNumber: entry.number,
        matchedPlayerId: match?.id || null,
      });
    });

    unplacedList.forEach((entry, i) => {
      const match = findMatch(players, entry.name, entry.number);
      logTrace(`Match "${entry.name}" #${entry.number} (unplaced) -> ${match ? `${match.name} (roster id ${match.id})` : 'NO MATCH'}`);
      newRows.push({
        key: `unplaced-${i}`,
        section: 'unplaced',
        position: '',
        detectedName: entry.name,
        detectedNumber: entry.number,
        matchedPlayerId: match?.id || null,
      });
    });

    setRows(newRows);
    setStep('review');
  };

  const handleScanImage = async (dataUrl: string, mimeType: string, providerToUse?: string, customKey?: string) => {
    const prov = (providerToUse || selectedProvider || 'openrouter') as AIProvider;
    setError(null);
    setErrorDetails(null);
    setIsAuthError(false);
    setStep('processing');
    logTrace(`Scanning image with ${prov.toUpperCase()} Vision Engine...`);

    const effectiveGeminiKey = customKey && prov === 'gemini' ? customKey : apiKeys?.geminiApiKey;
    const effectiveClaudeKey = customKey && prov === 'claude' ? customKey : apiKeys?.anthropicApiKey;
    const effectiveOpenRouterKey = customKey && prov === 'openrouter' ? customKey : (apiKeys?.openrouterImageApiKey || apiKeys?.openrouterApiKey);

    try {
      const requestStartedAt = Date.now();
      const res = await fetch('/api/import-lineup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: mimeType || 'image/jpeg',
          provider: prov,
          apiKeyOverride: prov === 'gemini' ? effectiveGeminiKey : (prov === 'claude' ? effectiveClaudeKey : effectiveOpenRouterKey),
          geminiApiKey: effectiveGeminiKey,
          anthropicApiKey: effectiveClaudeKey,
          openrouterApiKey: effectiveOpenRouterKey,
          openrouterImageApiKey: effectiveOpenRouterKey,
          openrouterModel: apiKeys?.openrouterModel,
          openrouterImageModel: apiKeys?.openrouterImageModel || apiKeys?.openrouterModel,
        }),
      });

      logTrace(`Response received in ${Date.now() - requestStartedAt}ms | HTTP status: ${res.status} ${res.statusText}`);

      const rawTextResponse = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawTextResponse);
      } catch (parseErr) {
        logTrace(`ERROR: response body is not valid JSON. First 300 chars: ${rawTextResponse.slice(0, 300)}`);
      }

      if (Array.isArray(data.debugLogs)) {
        setDebugLogs((prev) => [...prev, ...data.debugLogs.map((l: string) => `[SERVER] ${l}`)]);
      }

      if (!res.ok || !data.lineup) {
        const rawErrMsg = data.error || 'Lineup scan failed';
        const rawDetailsMsg = data.details || 'Could not extract the lineup from the photo.';
        logTrace(`Request failed: ${rawErrMsg} | ${rawDetailsMsg}`);

        const humanized = humanizeLineupError(rawErrMsg, rawDetailsMsg, prov);

        setIsAuthError(humanized.isKeyIssue);
        setError(humanized.title);
        setErrorDetails(humanized.details);
        if (humanized.isKeyIssue) {
          setShowKeyInput(true);
        }
        setStep('upload');
        return;
      }

      processLineupResponse(data);
    } catch (err: any) {
      logTrace(`FATAL CLIENT ERROR: ${err.message || String(err)}`);
      setError('Connection error');
      setErrorDetails(err.message || 'Something went wrong connecting to the server.');
      setStep('upload');
    }
  };

  const handleFileSelected = async (file: File) => {
    setDebugLogs([]);
    setError(null);
    setErrorDetails(null);
    setStep('processing');
    logTrace(`File selected: "${file.name}" | ${file.type || 'unknown format'} | ${(file.size / 1024).toFixed(1)} KB`);

    try {
      logTrace('Optimizing and scaling image for mobile phone scan...');
      const { dataUrl, mimeType, originalSizeKb, compressedSizeKb } = await compressAndResizeImage(file);
      logTrace(`Photo optimized: ${originalSizeKb} KB -> ${compressedSizeKb} KB (${mimeType})`);

      if (!dataUrl) {
        throw new Error('Image compression returned empty output');
      }

      lastImageBase64Ref.current = { dataUrl, mimeType };
      await handleScanImage(dataUrl, mimeType, selectedProvider);
    } catch (err: any) {
      logTrace(`Image compression failed: ${err.message || String(err)}`);
      setError('Image Processing Error');
      setErrorDetails('Could not process the selected photo on your device. Please try taking another photo or choosing a different image.');
      setStep('upload');
    }
  };

  const handleTextImport = async () => {
    if (!rawText.trim()) return;
    setError(null);
    setErrorDetails(null);
    setIsAuthError(false);
    setStep('processing');
    logTrace(`Parsing raw text (${rawText.length} chars)...`);

    try {
      const res = await fetch('/api/import-lineup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: rawText.trim(),
        }),
      });

      const data = await res.json();
      if (Array.isArray(data.debugLogs)) {
        setDebugLogs((prev) => [...prev, ...data.debugLogs.map((l: string) => `[SERVER] ${l}`)]);
      }

      if (!res.ok || !data.lineup) {
        setError(data.error || 'Text parse error');
        setErrorDetails(data.details || 'Could not parse the team sheet text.');
        setStep('upload');
        return;
      }

      processLineupResponse(data);
    } catch (err: any) {
      setError('Text parse failed');
      setErrorDetails(err.message || 'Could not parse text.');
      setStep('upload');
    }
  };

  const handleAddAsNewPlayer = (rowKey: string) => {
    const row = rows.find((r) => r.key === rowKey);
    if (!row) return;
    const newPlayer: Player = {
      id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: row.detectedName || `Player #${row.detectedNumber}`,
      nick: row.detectedName || `Player #${row.detectedNumber}`,
      number: row.detectedNumber,
      positions: row.position ? [row.position] : [],
      primaryZone: row.position || '',
      status: 'available',
      active: 0,
      bench: 0,
      note: 'Added from team-sheet import',
    };
    onUpdatePlayers([...players, newPlayer]);
    setRows((prev) => prev.map((r) => (r.key === rowKey ? { ...r, matchedPlayerId: newPlayer.id } : r)));
  };

  const handleAddAllUnmatched = () => {
    const unmatched = rows.filter((r) => !r.matchedPlayerId && (r.detectedName || r.detectedNumber));
    if (unmatched.length === 0) return;

    const newPlayers: Player[] = [];
    const updatedRows = [...rows];

    unmatched.forEach((row) => {
      const newPlayer: Player = {
        id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${Math.random().toString(36).substring(2, 5)}`,
        name: row.detectedName || `Player #${row.detectedNumber}`,
        nick: row.detectedName || `Player #${row.detectedNumber}`,
        number: row.detectedNumber,
        positions: row.position ? [row.position] : [],
        primaryZone: row.position || '',
        status: 'available',
        active: 0,
        bench: 0,
        note: 'Added from team-sheet import',
      };
      newPlayers.push(newPlayer);
      const idx = updatedRows.findIndex((r) => r.key === row.key);
      if (idx !== -1) {
        updatedRows[idx] = { ...updatedRows[idx], matchedPlayerId: newPlayer.id };
      }
    });

    onUpdatePlayers([...players, ...newPlayers]);
    setRows(updatedRows);
  };

  const handleChangeMatch = (rowKey: string, playerId: string) => {
    setRows((prev) => prev.map((r) => (r.key === rowKey ? { ...r, matchedPlayerId: playerId || null } : r)));
  };

  const handleChangePosition = (rowKey: string, position: string) => {
    setRows((prev) => prev.map((r) => (r.key === rowKey ? { ...r, position } : r)));
  };

  const handleApply = () => {
    const slots: Record<string, string> = {};
    const skipped: string[] = [];

    rows
      .filter((r) => r.section === 'onField')
      .forEach((r) => {
        if (r.matchedPlayerId && r.position) {
          slots[r.position] = r.matchedPlayerId;
        } else {
          skipped.push(`${r.detectedName} ${r.detectedNumber ? `#${r.detectedNumber}` : ''}`.trim());
        }
      });

    onUpdateLineup(slots);

    if (skipped.length > 0) {
      alert(`Lineup applied! ${skipped.length} player(s) couldn't be placed and were skipped: ${skipped.join(', ')}. You can assign them manually on the ground.`);
    }
    onClose();
  };

  const onFieldRows = rows.filter((r) => r.section === 'onField');
  const interchangeRows = rows.filter((r) => r.section === 'interchange');
  const unplacedRows = rows.filter((r) => r.section === 'unplaced');
  const unmatchedCount = rows.filter((r) => !r.matchedPlayerId).length;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0 bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center text-[var(--blue)]">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm text-[var(--navy)]">Import Starting Lineup</h3>
              <p className="text-[11px] text-gray-500 font-medium">Scan a whiteboard or paste your matchday team sheet</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 'upload' && (
            <div className="space-y-4">
              {/* Tab Selector: Photo Scan vs Text Paste */}
              <div className="flex bg-slate-100 p-1 rounded-xl">
                <button
                  onClick={() => { setActiveTab('photo'); setError(null); }}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    activeTab === 'photo' ? 'bg-white text-[var(--navy)] shadow-xs' : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Photo / Whiteboard Scan</span>
                </button>
                <button
                  onClick={() => { setActiveTab('text'); setError(null); }}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    activeTab === 'text' ? 'bg-white text-[var(--navy)] shadow-xs' : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Paste Team Sheet Text</span>
                </button>
              </div>

              {/* Vision Engine Selector (for photo scan) */}
              {activeTab === 'photo' && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">Vision Engine</span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {selectedProvider === 'openrouter'
                        ? (apiKeys?.openrouterImageModel || apiKeys?.openrouterModel || 'google/gemini-2.5-flash')
                        : selectedProvider === 'gemini'
                        ? 'gemini-2.5-flash'
                        : 'claude-3-5-sonnet'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-200/70 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => { setSelectedProvider('openrouter'); setError(null); }}
                      className={`py-1.5 px-2 text-[11px] font-bold rounded-md flex items-center justify-center gap-1 transition cursor-pointer ${
                        selectedProvider === 'openrouter'
                          ? 'bg-white text-emerald-800 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      <span>OpenRouter</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSelectedProvider('gemini'); setError(null); }}
                      className={`py-1.5 px-2 text-[11px] font-bold rounded-md flex items-center justify-center gap-1 transition cursor-pointer ${
                        selectedProvider === 'gemini'
                          ? 'bg-white text-blue-800 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-blue-600" />
                      <span>Gemini</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSelectedProvider('claude'); setError(null); }}
                      className={`py-1.5 px-2 text-[11px] font-bold rounded-md flex items-center justify-center gap-1 transition cursor-pointer ${
                        selectedProvider === 'claude'
                          ? 'bg-white text-amber-800 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-amber-600" />
                      <span>Claude</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Error Notice & Recovery Card */}
              {error && (
                <div className="rounded-xl p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs font-medium space-y-2.5 animate-fade-in">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-red-800">{error}</p>
                      {errorDetails && <p className="text-[11px] text-red-600 leading-relaxed font-sans">{errorDetails}</p>}
                    </div>
                  </div>

                  {/* Inline API Key Quick Entry & Re-Scan */}
                  {(showKeyInput || isAuthError) && (
                    <div className="pt-2 border-t border-red-200/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-red-900">
                          Configure {selectedProvider === 'gemini' ? 'Google Gemini' : selectedProvider === 'claude' ? 'Claude' : 'OpenRouter'} Key:
                        </span>
                        {selectedProvider === 'gemini' && (
                          <a
                            href="https://aistudio.google.com/app/apikey"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-blue-600 hover:underline font-bold"
                          >
                            Get Free Google Key →
                          </a>
                        )}
                        {selectedProvider === 'openrouter' && (
                          <a
                            href="https://openrouter.ai/keys"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-emerald-600 hover:underline font-bold"
                          >
                            Get OpenRouter Key →
                          </a>
                        )}
                        {selectedProvider === 'claude' && (
                          <a
                            href="https://console.anthropic.com/settings/keys"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-amber-600 hover:underline font-bold"
                          >
                            Get Claude Key →
                          </a>
                        )}
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="password"
                          value={inlineApiKeyInput}
                          onChange={(e) => setInlineApiKeyInput(e.target.value)}
                          placeholder={selectedProvider === 'gemini' ? 'AIzaSy...' : selectedProvider === 'claude' ? 'sk-ant-...' : 'sk-or-v1-...'}
                          className="flex-1 px-2.5 py-1.5 bg-white border border-red-300 rounded-lg text-xs font-mono text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <button
                          type="button"
                          disabled={!inlineApiKeyInput.trim()}
                          onClick={() => {
                            const trimmed = inlineApiKeyInput.trim();
                            if (!trimmed) return;
                            if (onUpdateApiKeys && apiKeys) {
                              if (selectedProvider === 'gemini') {
                                onUpdateApiKeys({ ...apiKeys, geminiApiKey: trimmed });
                              } else if (selectedProvider === 'claude') {
                                onUpdateApiKeys({ ...apiKeys, anthropicApiKey: trimmed });
                              } else {
                                onUpdateApiKeys({ ...apiKeys, openrouterImageApiKey: trimmed, openrouterApiKey: trimmed });
                              }
                            }
                            if (lastImageBase64Ref.current) {
                              handleScanImage(
                                lastImageBase64Ref.current.dataUrl,
                                lastImageBase64Ref.current.mimeType,
                                selectedProvider,
                                trimmed
                              );
                            }
                          }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs rounded-lg transition cursor-pointer shrink-0 shadow-xs"
                        >
                          Save & Scan
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Smart fallback actions */}
                  <div className="pt-2 border-t border-red-200 flex flex-wrap gap-1.5">
                    {lastImageBase64Ref.current && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (lastImageBase64Ref.current) {
                              setSelectedProvider('openrouter');
                              handleScanImage(lastImageBase64Ref.current.dataUrl, lastImageBase64Ref.current.mimeType, 'openrouter');
                            }
                          }}
                          className="px-2.5 py-1 bg-white hover:bg-emerald-50 text-emerald-700 font-bold text-[11px] rounded-lg border border-emerald-200 transition cursor-pointer flex items-center gap-1 shadow-2xs"
                        >
                          <Sparkles className="w-3 h-3 text-emerald-600" />
                          <span>Retry (OpenRouter)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (lastImageBase64Ref.current) {
                              setSelectedProvider('gemini');
                              handleScanImage(lastImageBase64Ref.current.dataUrl, lastImageBase64Ref.current.mimeType, 'gemini');
                            }
                          }}
                          className="px-2.5 py-1 bg-white hover:bg-blue-50 text-blue-700 font-bold text-[11px] rounded-lg border border-blue-200 transition cursor-pointer flex items-center gap-1 shadow-2xs"
                        >
                          <Sparkles className="w-3 h-3 text-blue-600" />
                          <span>Retry (Gemini)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (lastImageBase64Ref.current) {
                              setSelectedProvider('claude');
                              handleScanImage(lastImageBase64Ref.current.dataUrl, lastImageBase64Ref.current.mimeType, 'claude');
                            }
                          }}
                          className="px-2.5 py-1 bg-white hover:bg-amber-50 text-amber-700 font-bold text-[11px] rounded-lg border border-amber-200 transition cursor-pointer flex items-center gap-1 shadow-2xs"
                        >
                          <Sparkles className="w-3 h-3 text-amber-600" />
                          <span>Retry (Claude)</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => { setError(null); setErrorDetails(null); setActiveTab('text'); }}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 font-bold text-[11px] rounded-lg border border-slate-300 transition cursor-pointer flex items-center gap-1 shadow-2xs"
                    >
                      <FileText className="w-3 h-3 text-slate-600" />
                      <span>Paste Text Instead (No Key Required)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Photo Upload Mode */}
              {activeTab === 'photo' && (
                <div className="space-y-3">
                  <p className="text-xs text-[var(--muted)] font-medium leading-relaxed">
                    Snap a photo of your whiteboard magnet board or printed team sheet. Photos taken on iPhone are automatically optimized for maximum accuracy and instant upload.
                  </p>

                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileSelected(file);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={libraryInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileSelected(file);
                      e.target.value = '';
                    }}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="py-6 px-4 border-2 border-dashed border-blue-300 rounded-2xl bg-blue-50/60 hover:bg-blue-100/70 transition flex flex-col items-center justify-center gap-2 cursor-pointer group text-center shadow-2xs"
                    >
                      <div className="w-11 h-11 rounded-full bg-blue-600 text-white flex items-center justify-center transition group-hover:scale-105 shadow-xs">
                        <Camera className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-black text-[var(--navy)] block">Take Live Photo</span>
                        <span className="text-[10px] text-gray-500 font-semibold block mt-0.5">Launches iPhone Camera directly</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => libraryInputRef.current?.click()}
                      className="py-6 px-4 border-2 border-dashed border-slate-300 rounded-2xl bg-slate-50 hover:bg-slate-100 transition flex flex-col items-center justify-center gap-2 cursor-pointer group text-center shadow-2xs"
                    >
                      <div className="w-11 h-11 rounded-full bg-slate-700 text-white flex items-center justify-center transition group-hover:scale-105 shadow-xs">
                        <ImagePlus className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-black text-[var(--navy)] block">Choose from Library</span>
                        <span className="text-[10px] text-gray-500 font-semibold block mt-0.5">Select from iPhone Photos</span>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* Text Paste Mode */}
              {activeTab === 'text' && (
                <div className="space-y-3">
                  <p className="text-xs text-[var(--muted)] font-medium leading-relaxed">
                    Paste raw team sheet notes from WhatsApp, SMS, PlayHQ, email, or a message. InterchangeIQ parses AFL positions (FB, HB, C, HF, FF, FOLL, INT) automatically without requiring an external AI API key.
                  </p>

                  <textarea
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    rows={6}
                    placeholder={`B: Smith #4, Brown #12, Green #9\nHB: Taylor #1, Wilson #18, Clark #22\nC: Martin #3, Davies #7, Evans #15\nHF: White #8, Harris #20, Jackson #25\nF: King #10, Adams #11, Nelson #14\nFOLL: Miller #2, Robinson #5, Wright #6\nINT: Cooper #16, Hall #17, Ward #19, Scott #21`}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-gray-800 placeholder:text-gray-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />

                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setRawText(`FB: Smith #4, Brown #12, Green #9\nHB: Taylor #1, Wilson #18, Clark #22\nC: Martin #3, Davies #7, Evans #15\nHF: White #8, Harris #20, Jackson #25\nFF: King #10, Adams #11, Nelson #14\nFOLL: Miller #2, Robinson #5, Wright #6\nINT: Cooper #16, Hall #17, Ward #19, Scott #21`)}
                      className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      Insert Example AFL Sheet
                    </button>
                    <button
                      type="button"
                      disabled={!rawText.trim()}
                      onClick={handleTextImport}
                      className="px-4 py-2 bg-[var(--blue)] hover:opacity-90 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5 transition"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Parse &amp; Match Team</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Debug Trace Viewer */}
              {isDebugEnabled && debugLogs.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-gray-100">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Debug Trace:</span>
                  <div className="p-3 bg-black/90 rounded-xl border border-slate-800 space-y-1 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-48 overflow-y-auto">
                    {debugLogs.map((log, lIdx) => (
                      <div key={lIdx} className="whitespace-pre-wrap break-all text-emerald-400">
                        {log}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Processing Spinner State */}
          {step === 'processing' && (
            <div className="py-12 flex flex-col items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-[var(--blue)] animate-spin" />
              </div>
              <div className="text-center space-y-1">
                <p className="text-sm font-extrabold text-[var(--navy)]">Extracting Team Sheet...</p>
                <p className="text-xs text-gray-500 font-medium">Matching player names and numbers with your current roster</p>
              </div>

              {isDebugEnabled && debugLogs.length > 0 && (
                <div className="w-full space-y-1 pt-4">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Live Processing Trace:</span>
                  <div className="p-3 bg-black/90 rounded-xl border border-slate-800 space-y-1 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-48 overflow-y-auto">
                    {debugLogs.map((log, lIdx) => (
                      <div key={lIdx} className="whitespace-pre-wrap break-all text-emerald-400">
                        {log}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Review & Match State */}
          {step === 'review' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between bg-blue-50/50 p-3 rounded-xl border border-blue-100">
                <div className="text-xs text-[var(--navy)] font-medium">
                  Review extracted players below.
                  {unmatchedCount > 0 ? (
                    <span className="text-amber-700 font-bold ml-1"> {unmatchedCount} unmatched player(s) found.</span>
                  ) : (
                    <span className="text-emerald-700 font-bold ml-1"> All players matched to your roster!</span>
                  )}
                </div>
                {unmatchedCount > 0 && (
                  <button
                    onClick={handleAddAllUnmatched}
                    className="px-2.5 py-1 text-[11px] font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer transition flex items-center gap-1 shadow-xs"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create {unmatchedCount} Missing</span>
                  </button>
                )}
              </div>

              <RowSection
                title="On Field Starting 18"
                rows={onFieldRows}
                players={players}
                onChangeMatch={handleChangeMatch}
                onChangePosition={handleChangePosition}
                onAddNew={handleAddAsNewPlayer}
                showPosition
              />

              {interchangeRows.length > 0 && (
                <RowSection
                  title="Interchange Bench"
                  rows={interchangeRows}
                  players={players}
                  onChangeMatch={handleChangeMatch}
                  onChangePosition={handleChangePosition}
                  onAddNew={handleAddAsNewPlayer}
                />
              )}

              {unplacedRows.length > 0 && (
                <RowSection
                  title="Unplaced / Emergencies"
                  rows={unplacedRows}
                  players={players}
                  onChangeMatch={handleChangeMatch}
                  onChangePosition={handleChangePosition}
                  onAddNew={handleAddAsNewPlayer}
                />
              )}

              {isDebugEnabled && debugLogs.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-gray-100">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Debug Trace:</span>
                  <div className="p-3 bg-black/90 rounded-xl border border-slate-800 space-y-1 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-48 overflow-y-auto">
                    {debugLogs.map((log, lIdx) => (
                      <div key={lIdx} className="whitespace-pre-wrap break-all text-emerald-400">
                        {log}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        {step === 'review' ? (
          <div className="px-5 py-4 border-t border-gray-100 shrink-0 bg-slate-50/50 flex justify-between items-center">
            <button
              onClick={() => setStep('upload')}
              className="px-3.5 py-2 text-xs font-bold text-gray-600 hover:text-gray-800 hover:bg-gray-200/60 rounded-xl cursor-pointer transition flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Rescan</span>
            </button>
            <div className="flex gap-2">
              <button
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                onClick={handleApply}
                className="px-5 py-2 text-xs font-black text-white bg-[var(--blue)] hover:opacity-90 rounded-xl cursor-pointer flex items-center gap-1.5 transition shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Apply Starting Lineup</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="px-5 py-3 border-t border-gray-100 shrink-0 bg-slate-50/50 flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer transition"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function RowSection({
  title,
  rows,
  players,
  onChangeMatch,
  onChangePosition,
  onAddNew,
  showPosition,
}: {
  title: string;
  rows: MatchRow[];
  players: Player[];
  onChangeMatch: (rowKey: string, playerId: string) => void;
  onChangePosition: (rowKey: string, position: string) => void;
  onAddNew: (rowKey: string) => void;
  showPosition?: boolean;
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
        {title} ({rows.length})
      </h4>
      <div className="space-y-1.5">
        {rows.map((row) => (
          <div
            key={row.key}
            className={`flex items-center gap-2 p-2.5 rounded-xl border transition ${
              row.matchedPlayerId ? 'border-gray-200 bg-gray-50/60' : 'border-amber-200 bg-amber-50/60'
            }`}
          >
            {showPosition && (
              <select
                value={row.position}
                onChange={(e) => onChangePosition(row.key, e.target.value)}
                className="text-[11px] font-black bg-white border border-gray-200 rounded-lg px-1.5 py-1 w-16 shrink-0 cursor-pointer shadow-2xs"
              >
                {ON_FIELD_POSITION_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            )}
            <div className="flex-1 min-w-0">
              <span className="text-xs font-bold text-gray-800">{row.detectedName || '(Unnamed)'}</span>
              {row.detectedNumber && (
                <span className="text-[10px] text-gray-400 font-semibold ml-1.5">#{row.detectedNumber}</span>
              )}
            </div>
            <select
              value={row.matchedPlayerId || ''}
              onChange={(e) => onChangeMatch(row.key, e.target.value)}
              className="text-[11px] font-bold bg-white border border-gray-200 rounded-lg px-2 py-1 flex-1 min-w-0 max-w-[170px] cursor-pointer shadow-2xs"
            >
              <option value="">— Select Roster Player —</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.number ? `#${p.number}` : ''}
                </option>
              ))}
            </select>
            {!row.matchedPlayerId && (
              <button
                onClick={() => onAddNew(row.key)}
                title="Add as a new roster player"
                className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer shrink-0 transition"
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
