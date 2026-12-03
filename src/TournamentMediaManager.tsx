import { useEffect, useState } from 'react';
import { Film, RefreshCw, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Tournament = { id: string; name: string };
type TournamentMedia = { id: string; tournament_id: string; storage_path: string; video_url: string; duration_seconds: number };

type TournamentMediaManagerProps = { tournaments: Tournament[]; onNotice: (message: string) => void };

function formatDuration(seconds: number): string { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }

function TournamentMediaManager({ tournaments, onNotice }: TournamentMediaManagerProps) {
  const [media, setMedia] = useState<TournamentMedia[]>([]);
  const [selectedTournament, setSelectedTournament] = useState(tournaments[0]?.id ?? '');
  const [uploading, setUploading] = useState(false);

  const loadMedia = async () => {
    const result = await supabase.from('tournament_media').select('*').order('created_at', { ascending: false });
    if (!result.error) setMedia((result.data ?? []) as TournamentMedia[]);
  };

  useEffect(() => { void loadMedia(); }, []);
  useEffect(() => { if (!selectedTournament && tournaments[0]) setSelectedTournament(tournaments[0].id); }, [selectedTournament, tournaments]);

  const currentMedia = media.find((item) => item.tournament_id === selectedTournament);
  const selectedName = tournaments.find((item) => item.id === selectedTournament)?.name ?? 'Tournament';

  const uploadVideo = async (file: File) => {
    if (file.type !== 'video/mp4' || file.size > 50 * 1024 * 1024) {
      onNotice('Choose an MP4 video smaller than 50 MB.');
      return;
    }
    setUploading(true);
    const duration = await new Promise<number>((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => { URL.revokeObjectURL(video.src); resolve(Math.round(video.duration)); };
      video.onerror = () => resolve(0);
      video.src = URL.createObjectURL(file);
    });
    if (currentMedia) await supabase.storage.from('tournament-media').remove([currentMedia.storage_path]);
    const path = `videos/${selectedTournament}-${Date.now()}.mp4`;
    const upload = await supabase.storage.from('tournament-media').upload(path, file, { contentType: 'video/mp4', upsert: false });
    if (upload.error) { onNotice('The video upload could not be completed.'); setUploading(false); return; }
    const videoUrl = supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl;
    const saved = await supabase.from('tournament_media').upsert({ tournament_id: selectedTournament, storage_path: path, video_url: videoUrl, duration_seconds: duration, updated_at: new Date().toISOString() }, { onConflict: 'tournament_id' }).select().maybeSingle();
    if (saved.error) onNotice('The video record could not be saved.');
    else { await loadMedia(); onNotice(`${selectedName} video uploaded.`); }
    setUploading(false);
  };

  const removeVideo = async () => {
    if (!currentMedia) return;
    const storageResult = await supabase.storage.from('tournament-media').remove([currentMedia.storage_path]);
    const databaseResult = await supabase.from('tournament_media').delete().eq('id', currentMedia.id);
    if (storageResult.error || databaseResult.error) onNotice('The tournament video could not be removed.');
    else { setMedia((current) => current.filter((item) => item.id !== currentMedia.id)); onNotice(`${selectedName} video removed.`); }
  };

  return <section className="media-manager command-panel"><div className="media-manager-heading"><div><div className="theme-editor-kicker"><Film size={14} /> Tournament profiles</div><h3>Tournament Video Upload</h3><p>Attach one inline MP4 video to every tournament card.</p></div><label className="media-select">Tournament<select value={selectedTournament} onChange={(event) => setSelectedTournament(event.target.value)}>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label></div><div className="media-manager-body">{currentMedia ? <div className="media-preview"><video src={currentMedia.video_url} controls playsInline preload="metadata" /><div className="media-preview-meta"><span><b>VIDEO</b> {formatDuration(currentMedia.duration_seconds)}</span><button onClick={() => void removeVideo()}><Trash2 size={14} /> Remove</button></div></div> : <div className="media-empty"><Film size={24} /><b>No video attached to {selectedName}</b><span>Upload an MP4 to show a playable video thumbnail on the public card.</span></div>}<div className="media-upload-actions"><label className="media-upload-button"><Upload size={16} /> {uploading ? 'Uploading…' : currentMedia ? 'Replace video' : 'Upload MP4'}<input type="file" accept="video/mp4" disabled={uploading || !selectedTournament} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadVideo(file); event.currentTarget.value = ''; }} /></label><button className="media-refresh" onClick={() => void loadMedia()}><RefreshCw size={15} /> Refresh</button></div></div></section>;
}

export default TournamentMediaManager;
