import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import {
  listR2Objects,
  deleteR2Keys,
  deleteR2Prefix,
  extractR2KeyFromUrl,
  R2ObjectInfo,
} from '../../lib/r2';
import { ICONS } from '../../constants';
import Button from '../../components/ui/Button';

interface ActiveAlbumUsage {
  id: string;
  nome_galeria: string;
  data_evento?: string;
  created_at?: string;
  capa_url?: string;
  bytes: number;
  fileCount: number;
}

interface ScanSummary {
  totalBytes: number;
  totalFiles: number;
  orphanKeys: string[];
  orphanBytes: number;
  orphanAlbumFoldersCount: number;
  orphanCoversCount: number;
  orphanPhotosCount: number;
  otherOrphansCount: number;
  activeAlbums: ActiveAlbumUsage[];
}

const FREE_TIER_GB = 10;
const PRICE_PER_GB_USD = 0.015;

const formatBytes = (bytes: number): string => {
  if (bytes <= 0) return '0 MB';
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / 1024 ** 2;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
};

const StorageR2: React.FC = () => {
  const [scanning, setScanning] = useState(true);
  const [scanProgress, setScanProgress] = useState('Conectando ao Cloudflare R2...');
  const [cleaningStatus, setCleaningStatus] = useState<string | null>(null);
  const [confirmOrphanClean, setConfirmOrphanClean] = useState(false);
  const [confirmDeleteAlbumId, setConfirmDeleteAlbumId] = useState<string | null>(null);
  const [deletingAlbumId, setDeletingAlbumId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [summary, setSummary] = useState<ScanSummary | null>(null);

  useEffect(() => {
    scanStorage();
  }, []);

  const fetchAllAlbums = async () => {
    const all: any[] = [];
    let from = 0;
    const step = 1000;
    while (true) {
      const { data, error } = await supabase
        .from('albums')
        .select('id, nome_galeria, capa_url, data_evento, created_at')
        .range(from, from + step - 1);
      if (error) throw error;
      if (!data || data.length === 0) break;
      all.push(...data);
      if (data.length < step) break;
      from += step;
    }
    return all;
  };

  const fetchAllPhotoKeys = async () => {
    const keys = new Set<string>();
    let from = 0;
    const step = 1000;
    while (true) {
      const { data, error } = await supabase
        .from('photos')
        .select('r2_key_original, r2_key_thumbnail, r2_key_watermarked')
        .range(from, from + step - 1);
      if (error) throw error;
      if (!data || data.length === 0) break;
      for (const row of data) {
        if (row.r2_key_original) keys.add(row.r2_key_original);
        if (row.r2_key_thumbnail) keys.add(row.r2_key_thumbnail);
        if (row.r2_key_watermarked) keys.add(row.r2_key_watermarked);
      }
      if (data.length < step) break;
      from += step;
    }
    return keys;
  };

  const scanStorage = async () => {
    try {
      setScanning(true);
      setConfirmOrphanClean(false);
      setConfirmDeleteAlbumId(null);
      setScanProgress('Listando arquivos no Cloudflare R2...');

      const [r2Objects, activeAlbumsRaw, activePhotoKeys] = await Promise.all([
        listR2Objects(undefined, (count) => {
          setScanProgress(`Lendo bucket R2... (${count.toLocaleString('pt-BR')} arquivos)`);
        }),
        fetchAllAlbums(),
        fetchAllPhotoKeys(),
      ]);

      setScanProgress('Comparando com o banco de dados...');

      const activeAlbumMap = new Map<string, any>();
      const activeCoverKeys = new Set<string>();
      const usageByAlbum: Record<string, ActiveAlbumUsage> = {};

      for (const alb of activeAlbumsRaw) {
        activeAlbumMap.set(alb.id, alb);
        usageByAlbum[alb.id] = {
          id: alb.id,
          nome_galeria: alb.nome_galeria || 'Sem nome',
          data_evento: alb.data_evento,
          created_at: alb.created_at,
          capa_url: alb.capa_url,
          bytes: 0,
          fileCount: 0,
        };
        const coverKey = extractR2KeyFromUrl(alb.capa_url);
        if (coverKey) activeCoverKeys.add(coverKey);
      }

      const now = Date.now();
      const oneHourMs = 60 * 60 * 1000;
      const twentyFourHoursMs = 24 * oneHourMs;

      let totalBytes = 0;
      let orphanBytes = 0;
      const orphanKeys: string[] = [];
      const orphanAlbumFolders = new Set<string>();
      let orphanCoversCount = 0;
      let orphanPhotosCount = 0;
      let otherOrphansCount = 0;

      for (const obj of r2Objects as R2ObjectInfo[]) {
        totalBytes += obj.size;
        const modifiedMs = obj.lastModified ? new Date(obj.lastModified).getTime() : 0;
        const ageMs = modifiedMs ? now - modifiedMs : twentyFourHoursMs + 1;

        if (obj.key.startsWith('albums/')) {
          const parts = obj.key.split('/');
          const albumId = parts[1];
          if (albumId && activeAlbumMap.has(albumId)) {
            usageByAlbum[albumId].bytes += obj.size;
            usageByAlbum[albumId].fileCount += 1;
            if (!activePhotoKeys.has(obj.key) && ageMs > twentyFourHoursMs) {
              orphanKeys.push(obj.key);
              orphanBytes += obj.size;
              orphanPhotosCount++;
            }
          } else if (albumId) {
            orphanKeys.push(obj.key);
            orphanBytes += obj.size;
            orphanAlbumFolders.add(albumId);
          }
        } else if (obj.key.startsWith('covers/')) {
          if (!activeCoverKeys.has(obj.key) && ageMs > oneHourMs) {
            orphanKeys.push(obj.key);
            orphanBytes += obj.size;
            orphanCoversCount++;
          }
        } else if (obj.key.startsWith('brand/')) {
          // Mantém logos e marcas d'água protegidos
        } else if (ageMs > oneHourMs) {
          orphanKeys.push(obj.key);
          orphanBytes += obj.size;
          otherOrphansCount++;
        }
      }

      const activeAlbums = Object.values(usageByAlbum).sort((a, b) => b.bytes - a.bytes);

      setSummary({
        totalBytes,
        totalFiles: r2Objects.length,
        orphanKeys,
        orphanBytes,
        orphanAlbumFoldersCount: orphanAlbumFolders.size,
        orphanCoversCount,
        orphanPhotosCount,
        otherOrphansCount,
        activeAlbums,
      });
    } catch (err: any) {
      console.error('Erro ao escanear R2:', err);
      setFeedback({
        type: 'error',
        message: `Erro ao escanear R2: ${err.message || 'Falha na conexão'}`,
      });
    } finally {
      setScanning(false);
    }
  };

  const handleCleanOrphans = async () => {
    if (!summary || summary.orphanKeys.length === 0) return;
    try {
      setFeedback(null);
      setConfirmOrphanClean(false);
      setCleaningStatus(`Removendo ${summary.orphanKeys.length.toLocaleString('pt-BR')} arquivos órfãos...`);

      const freedBytesEstimate = summary.orphanBytes;
      const { deleted, failed } = await deleteR2Keys(summary.orphanKeys, (done, total) => {
        setCleaningStatus(`Limpando R2: ${done.toLocaleString('pt-BR')} / ${total.toLocaleString('pt-BR')} arquivos`);
      });

      if (failed.length > 0) {
        setFeedback({
          type: 'error',
          message: `${deleted} arquivos removidos, mas ${failed.length} falharam. Rode a varredura novamente.`,
        });
      } else {
        setFeedback({
          type: 'success',
          message: `Limpeza concluída! ${deleted.toLocaleString('pt-BR')} arquivos órfãos removidos (${formatBytes(freedBytesEstimate)} liberados no R2).`,
        });
      }
      await scanStorage();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: `Erro durante a limpeza: ${err.message}`,
      });
    } finally {
      setCleaningStatus(null);
    }
  };

  const handleDeleteActiveAlbum = async (album: ActiveAlbumUsage) => {
    try {
      setFeedback(null);
      setConfirmDeleteAlbumId(null);
      setDeletingAlbumId(album.id);
      setCleaningStatus(`Apagando "${album.nome_galeria}" do R2...`);

      const { failed } = await deleteR2Prefix(`albums/${album.id}/`, (done, total) => {
        setCleaningStatus(`Apagando "${album.nome_galeria}": ${done}/${total} arquivos do R2`);
      });

      if (failed.length > 0) {
        throw new Error(`Falha ao apagar ${failed.length} arquivos no R2.`);
      }

      if (album.capa_url && summary) {
        const coverKey = extractR2KeyFromUrl(album.capa_url);
        const usedElsewhere = summary.activeAlbums.some(
          (a) => a.id !== album.id && a.capa_url === album.capa_url
        );
        if (coverKey && !usedElsewhere) {
          await deleteR2Keys([coverKey]).catch(() => {});
        }
      }

      setCleaningStatus('Removendo álbum do banco de dados...');
      const { error } = await supabase.from('albums').delete().eq('id', album.id);
      if (error) throw error;

      setFeedback({
        type: 'success',
        message: `Álbum "${album.nome_galeria}" excluído do banco e do R2 (${formatBytes(album.bytes)} liberados).`,
      });
      await scanStorage();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: `Erro ao excluir álbum: ${err.message}`,
      });
    } finally {
      setDeletingAlbumId(null);
      setCleaningStatus(null);
    }
  };

  const totalGB = summary ? summary.totalBytes / 1024 ** 3 : 0;
  const activeOnlyGB = summary ? (summary.totalBytes - summary.orphanBytes) / 1024 ** 3 : 0;
  const estimatedUsd = Math.max(0, totalGB - FREE_TIER_GB) * PRICE_PER_GB_USD;
  const afterCleanUsd = Math.max(0, activeOnlyGB - FREE_TIER_GB) * PRICE_PER_GB_USD;
  const freeTierPercent = Math.min(100, (totalGB / FREE_TIER_GB) * 100);

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-3xl font-black text-white tracking-tighter uppercase">Armazenamento R2 &amp; Limpeza</h2>
          <p className="text-slate-500 font-medium text-sm">
            Remova arquivos órfãos de álbuns já apagados e controle o espaço dentro da cota gratuita (10 GB).
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="rounded-xl border-white/10 text-[10px] uppercase font-black tracking-widest text-slate-300"
          onClick={scanStorage}
          disabled={scanning || !!cleaningStatus}
        >
          {scanning ? 'Escaneando...' : 'Atualizar Varredura'}
        </Button>
      </header>

      {feedback && (
        <div
          className={`p-5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-4 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-red-600/10 border-red-600/30 text-red-400'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-[10px] font-black uppercase tracking-widest opacity-70 hover:opacity-100"
          >
            Fechar
          </button>
        </div>
      )}

      {(scanning || cleaningStatus) && (
        <div className="bg-red-600/10 border border-red-600/20 p-6 rounded-2xl flex items-center gap-4 animate-pulse">
          <div className="w-5 h-5 border-2 border-red-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
          <span className="text-xs font-black uppercase text-red-500 tracking-widest">
            {cleaningStatus || scanProgress}
          </span>
        </div>
      )}

      {summary && !scanning && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-[#0a0a0a] border border-white/5 p-8 rounded-[2.5rem] shadow-2xl space-y-4">
              <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest">Uso Atual no R2</p>
              <div className="flex items-baseline gap-3">
                <span className="text-3xl font-black text-white">{formatBytes(summary.totalBytes)}</span>
                <span className="text-xs font-bold text-slate-600">
                  {summary.totalFiles.toLocaleString('pt-BR')} arquivos
                </span>
              </div>
              <div className="space-y-2 pt-2">
                <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                  <span className={totalGB <= FREE_TIER_GB ? 'text-emerald-500' : 'text-red-500'}>
                    {totalGB <= FREE_TIER_GB ? 'Dentro dos 10 GB Grátis' : `${(totalGB - FREE_TIER_GB).toFixed(2)} GB excedentes`}
                  </span>
                  <span className="text-slate-600">Meta: 10 GB</span>
                </div>
                <div className="w-full h-2.5 bg-black rounded-full overflow-hidden border border-white/5">
                  <div
                    className={`h-full transition-all duration-700 ${
                      totalGB <= FREE_TIER_GB ? 'bg-emerald-500' : 'bg-red-600'
                    }`}
                    style={{ width: `${freeTierPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="bg-[#0a0a0a] border border-white/5 p-8 rounded-[2.5rem] shadow-2xl space-y-4">
              <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest">
                Lixo Órfão (Álbuns/Capas Excluídos)
              </p>
              <div className="flex items-baseline gap-3">
                <span className={`text-3xl font-black ${summary.orphanBytes > 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                  {formatBytes(summary.orphanBytes)}
                </span>
                <span className="text-xs font-bold text-slate-600">
                  {summary.orphanKeys.length.toLocaleString('pt-BR')} arquivos
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                {summary.orphanKeys.length > 0
                  ? `${summary.orphanAlbumFoldersCount} álbuns excluídos, ${summary.orphanCoversCount} capas antigas e ${summary.orphanPhotosCount} fotos falhas ocupando espaço à toa.`
                  : 'Nenhum arquivo órfão encontrado. Seu bucket está limpo!'}
              </p>
            </div>

            <div className="bg-[#0a0a0a] border border-white/5 p-8 rounded-[2.5rem] shadow-2xl space-y-4">
              <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest">
                Fatura Mensal Estimada (R2)
              </p>
              <div className="flex items-baseline gap-3">
                <span className="text-3xl font-black text-white">US$ {estimatedUsd.toFixed(2)}</span>
                <span className="text-xs font-bold text-slate-600">/ mês</span>
              </div>
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                {summary.orphanBytes > 0
                  ? `Após limpar os órfãos, cai para ~US$ ${afterCleanUsd.toFixed(2)}/mês (${activeOnlyGB.toFixed(2)} GB ativos).`
                  : '10 GB grátis + US$ 0,015 por GB adicional/mês.'}
              </p>
            </div>
          </div>

          {summary.orphanKeys.length > 0 && (
            <div className="bg-red-600/10 border border-red-600/30 rounded-[2.5rem] p-8 md:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
              <div className="space-y-2">
                <h3 className="text-xl font-black text-white uppercase tracking-tight">
                  Liberar {formatBytes(summary.orphanBytes)} de arquivos órfãos agora
                </h3>
                <p className="text-slate-300 text-sm font-medium max-w-2xl">
                  Esses {summary.orphanKeys.length.toLocaleString('pt-BR')} arquivos pertencem a álbuns ou capas que já foram apagados do sistema no passado, mas ficaram acumulados no Cloudflare R2 cobrando mensalidade. Nenhum álbum ativo será afetado.
                </p>
              </div>

              {!confirmOrphanClean ? (
                <Button
                  variant="primary"
                  className="rounded-2xl px-8 py-5 font-black uppercase text-xs shrink-0"
                  onClick={() => setConfirmOrphanClean(true)}
                  disabled={!!cleaningStatus}
                >
                  {ICONS.Delete} <span>Limpar Órfãos do R2</span>
                </Button>
              ) : (
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <Button
                    variant="danger"
                    className="rounded-2xl px-6 py-4 font-black uppercase text-xs"
                    onClick={handleCleanOrphans}
                    disabled={!!cleaningStatus}
                  >
                    Confirmar Exclusão ({formatBytes(summary.orphanBytes)})
                  </Button>
                  <Button
                    variant="ghost"
                    className="rounded-2xl px-5 py-4 font-black uppercase text-xs border border-white/10"
                    onClick={() => setConfirmOrphanClean(false)}
                    disabled={!!cleaningStatus}
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="bg-[#0a0a0a] border border-white/5 rounded-[3rem] overflow-hidden shadow-2xl">
            <div className="p-8 md:p-10 border-b border-white/5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h3 className="text-xl font-black text-white uppercase tracking-tight">
                  Espaço por Álbum Ativo ({summary.activeAlbums.length})
                </h3>
                <p className="text-slate-500 text-xs font-bold mt-1 uppercase tracking-widest">
                  Ordenados do maior para o menor. Excluir aqui remove do banco e do R2 juntos.
                </p>
              </div>
            </div>

            <div className="divide-y divide-white/5">
              {summary.activeAlbums.map((album) => {
                const albumGB = album.bytes / 1024 ** 3;
                const albumMonthlyUsd = albumGB * PRICE_PER_GB_USD;
                const isConfirming = confirmDeleteAlbumId === album.id;
                const isDeleting = deletingAlbumId === album.id;

                return (
                  <div
                    key={album.id}
                    className="p-6 md:px-10 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-white/[0.015] transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <h4 className="text-base font-black text-white uppercase tracking-tight truncate">
                        {album.nome_galeria}
                      </h4>
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">
                        {album.fileCount.toLocaleString('pt-BR')} arquivos no R2 • Criado em{' '}
                        {album.created_at ? new Date(album.created_at).toLocaleDateString('pt-BR') : '--'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 md:gap-6 shrink-0">
                      <div className="text-left md:text-right">
                        <p className="text-base font-black text-white">{formatBytes(album.bytes)}</p>
                        <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                          ~US$ {albumMonthlyUsd.toFixed(2)}/mês
                        </p>
                      </div>

                      {!isConfirming ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-xl border border-red-600/20 text-red-500 hover:bg-red-600 hover:text-white"
                          onClick={() => setConfirmDeleteAlbumId(album.id)}
                          disabled={!!cleaningStatus || isDeleting}
                        >
                          {ICONS.Delete} <span>Excluir</span>
                        </Button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            className="rounded-xl"
                            onClick={() => handleDeleteActiveAlbum(album)}
                            isLoading={isDeleting}
                            disabled={!!cleaningStatus}
                          >
                            Confirmar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="rounded-xl border border-white/10"
                            onClick={() => setConfirmDeleteAlbumId(null)}
                            disabled={isDeleting}
                          >
                            Cancelar
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {summary.activeAlbums.length === 0 && (
                <div className="p-12 text-center text-slate-600 font-black text-xs uppercase tracking-widest">
                  Nenhum álbum ativo encontrado.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default StorageR2;
