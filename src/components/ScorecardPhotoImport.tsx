import React, { useState } from 'react';
import { ApiKeySettings, Player, SkillAssessment } from '../types';
import { Upload, X, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';

interface ScorecardPhotoImportProps {
  player: Player;
  apiKeys?: ApiKeySettings;
  onUpdatePlayer: (player: Player) => void;
  onAddAssessment: (assessment: SkillAssessment) => void;
  onClose: () => void;
}

interface ScorecardData {
  player?: { name?: string; number?: string; gender?: string; ageGroup?: string; heightCm?: number | null };
  skills?: { kicking?: number | null; cleanHands?: number | null; contest?: number | null; footyIq?: number | null };
  testing?: { agilityTime?: string | null; sprint20m?: string | null; standingVerticalCm?: number | null; timeTrial2km?: string | null };
  comments?: string[];
}

function resizeImage(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.88), mimeType: 'image/jpeg' });
      };
      image.onerror = () => reject(new Error('Could not decode the image.'));
      image.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// Competition scorecards commonly use a 1-3 rubric, while InterchangeIQ
// stores player skill ratings on a 1-10 scale.
function mapCompetitionRating(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (value <= 3) return Math.max(1, Math.min(10, Math.round((value / 3) * 10)));
  return Math.max(1, Math.min(10, Math.round(value)));
}

export default function ScorecardPhotoImport({ player, apiKeys, onUpdatePlayer, onAddAssessment, onClose }: ScorecardPhotoImportProps) {
  const [isScanning, setIsScanning] = useState(false);
  const [scorecard, setScorecard] = useState<ScorecardData | null>(null);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setIsScanning(true);
    setError('');
    try {
      const image = await resizeImage(file);
      const provider = apiKeys?.geminiApiKey ? 'gemini' : apiKeys?.anthropicApiKey ? 'claude' : 'openrouter';
      const apiKey = provider === 'gemini' ? apiKeys?.geminiApiKey : provider === 'claude' ? apiKeys?.anthropicApiKey : (apiKeys?.openrouterImageApiKey || apiKeys?.openrouterApiKey);
      const response = await fetch('/api/import-lineup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: image.dataUrl,
          mimeType: image.mimeType,
          documentType: 'scorecard',
          provider,
          apiKeyOverride: apiKey,
          geminiApiKey: apiKeys?.geminiApiKey,
          anthropicApiKey: apiKeys?.anthropicApiKey,
          openrouterApiKey: apiKeys?.openrouterApiKey,
          openrouterImageApiKey: apiKeys?.openrouterImageApiKey,
          openrouterModel: apiKeys?.openrouterModel,
          openrouterImageModel: apiKeys?.openrouterImageModel || apiKeys?.openrouterModel,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.scorecard) throw new Error(data.details || data.error || 'Scorecard scan failed.');
      setScorecard(data.scorecard);
    } catch (err: any) {
      setError(err.message || 'Could not import scorecard.');
    } finally {
      setIsScanning(false);
    }
  };

  const saveScorecard = () => {
    if (!scorecard) return;
    setIsSaving(true);
    const skills = scorecard.skills || {};
    const testing = scorecard.testing || {};
    const kicking = mapCompetitionRating(skills.kicking);
    const cleanHands = mapCompetitionRating(skills.cleanHands);
    const contest = mapCompetitionRating(skills.contest);
    const footyIq = mapCompetitionRating(skills.footyIq);
    const nextPlayer: Player = {
      ...player,
      ...(kicking != null ? { kickAccuracyRating: kicking } : {}),
      ...(cleanHands != null ? { handballRating: cleanHands } : {}),
      ...(contest != null ? { tacklingRating: contest } : {}),
      ...(footyIq != null ? { gameSenseRating: footyIq } : {}),
      ...(scorecard.player?.heightCm != null ? { heightCm: scorecard.player.heightCm } : {}),
    };
    onUpdatePlayer(nextPlayer);
    onAddAssessment({
      id: `combine-${Date.now()}`,
      playerId: player.id,
      date: new Date().toISOString().slice(0, 10),
      seasonLabel: 'Imported Competition Scorecard',
      isCombineTest: true,
      assessmentType: 'Combine Test',
      gender: player.gender,
      ageGroup: player.ageGroup,
      timeTrial2km: testing.timeTrial2km || undefined,
      sprint20m: testing.sprint20m || undefined,
      agilityTime: testing.agilityTime || undefined,
      standingVerticalCm: testing.standingVerticalCm || undefined,
      fitnessRating: player.fitnessRating ?? 7,
      preferredFoot: player.preferredFoot || 'Right',
      kickDistanceMeters: player.kickDistanceMeters ?? 45,
      kickAccuracyRating: kicking ?? player.kickAccuracyRating ?? 7,
      oppositeFootRating: player.oppositeFootRating ?? 6,
      handballRating: cleanHands ?? player.handballRating ?? 8,
      markingRating: player.markingRating ?? 7,
      tacklingRating: contest ?? player.tacklingRating ?? 8,
      gameSenseRating: footyIq ?? player.gameSenseRating ?? 8,
      developmentGoals: '',
      coachNotes: (scorecard.comments || []).join(' '),
    });
    setIsSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div><h3 className="text-base font-black text-slate-900">Import Competition Scorecard</h3><p className="text-xs text-slate-500">Map results into this player's assessment record.</p></div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <label className="flex items-center justify-center gap-2 p-5 border-2 border-dashed border-blue-200 bg-blue-50/50 rounded-xl text-sm font-black text-blue-700 cursor-pointer">
          {isScanning ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
          {isScanning ? 'Reading scorecard...' : 'Upload scorecard image'}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
        </label>
        {error && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-bold text-red-700 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</div>}
        {scorecard && (
          <div className="space-y-3 text-xs font-bold text-slate-800">
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl"><CheckCircle2 className="inline w-4 h-4 text-emerald-600 mr-1" />Review extracted values before saving.</div>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(scorecard.skills || {}).map(([key, value]) => <div key={key} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg"><span className="block text-[10px] uppercase text-slate-400">{key}</span>{value ?? 'Not recorded'}</div>)}
              {Object.entries(scorecard.testing || {}).map(([key, value]) => <div key={key} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg"><span className="block text-[10px] uppercase text-slate-400">{key}</span>{value ?? 'Not recorded'}</div>)}
            </div>
            <button onClick={saveScorecard} disabled={isSaving} className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black">{isSaving ? 'Saving...' : 'Save to Player Assessment'}</button>
          </div>
        )}
      </div>
    </div>
  );
}
