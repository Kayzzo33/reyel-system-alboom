
import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { uploadPhotoWithThumbnail, uploadPhotoToR2, deleteR2Prefix, deleteR2Keys, extractR2KeyFromUrl, R2_CONFIG } from '../../lib/r2';
import { ICONS, COLORS } from '../../constants';
import Button from '../../components/ui/Button';
import { Album, Client, Photo, Profile } from '../../types';

const Albums: React.FC<{ initialOpenModal?: boolean; onModalClose?: () => void; onOpenStorage?: () => void }> = ({ initialOpenModal, onModalClose, onOpenStorage }) => {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [step, setStep] = useState(1);
  
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null);
  const [albumPhotos, setAlbumPhotos] = useState<Photo[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [deleteProgress, setDeleteProgress] = useState<string | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const [newAlbum, setNewAlbum] = useState({
    nome: '',
    nome_galeria: '',
    descricao: '',
    categoria: 'Event',
    preco_por_foto: 15,
    max_selecoes: 50,
    data_evento: new Date().toISOString().split('T')[0],
    capa_url: ''
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const capaInputRef = useRef<HTMLInputElement>(null);
  const [createdAlbumId, setCreatedAlbumId] = useState<string | null>(null);
  const [uploadingCapa, setUploadingCapa] = useState(false);

  useEffect(() => {
    fetchAlbums();
    fetchProfile();
    if (initialOpenModal) {
      handleOpenCreateModal();
      if (onModalClose) onModalClose();
    }
  }, [initialOpenModal]);

  const fetchProfile = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
      setProfile(data);
    }
  };

  const fetchAlbums = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase.from('albums').select('*, photos(count)').order('created_at', { ascending: false });
      if (error) throw error;
      setAlbums(data || []);
    } catch (e) {
      console.error("Erro ao buscar álbuns:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateModal = () => {
    setNewAlbum({
      nome: '',
      nome_galeria: '',
      descricao: '',
      categoria: 'Event',
      preco_por_foto: profile?.default_price_per_photo || 15,
      max_selecoes: 50,
      data_evento: new Date().toISOString().split('T')[0],
      capa_url: ''
    });
    setIsEditing(false);
    setStep(1);
    setIsModalOpen(true);
  };

  const handleCapaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingCapa(true);
      // Caminho limpo para evitar erros de assinatura do S3/R2
      const fileName = `capa-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
      const path = `covers/${fileName}`;
      
      const { url } = await uploadPhotoToR2(file, path);
      setNewAlbum(prev => ({ ...prev, capa_url: url }));
    } catch (err: any) { 
      console.error("Erro upload capa detalhado:", err);
      alert("Falha ao subir imagem. Tente uma imagem menor ou verifique sua conexão."); 
    } finally { 
      setUploadingCapa(false); 
      if (e.target) e.target.value = '';
    }
  };

  const handleSaveAlbum = async () => {
    if (!newAlbum.nome_galeria) return alert('O nome da galeria é obrigatório.');
    
    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) throw new Error("Sessão expirada.");

      const payload = {
        nome: newAlbum.nome_galeria,
        nome_galeria: newAlbum.nome_galeria,
        descricao: newAlbum.descricao || '',
        categoria: newAlbum.categoria || 'Event',
        preco_por_foto: Number(newAlbum.preco_por_foto) || 0,
        max_selecoes: Number(newAlbum.max_selecoes) || 0,
        data_evento: newAlbum.data_evento,
        capa_url: newAlbum.capa_url || ''
      };
      
      if (isEditing && selectedAlbum) {
        const oldCapaUrl = selectedAlbum.capa_url;
        const { error } = await supabase
          .from('albums')
          .update(payload)
          .eq('id', selectedAlbum.id);

        if (error) throw error;

        if (oldCapaUrl && oldCapaUrl !== payload.capa_url) {
          const oldCoverKey = extractR2KeyFromUrl(oldCapaUrl);
          const usedElsewhere = albums.some(a => a.id !== selectedAlbum.id && a.capa_url === oldCapaUrl);
          if (oldCoverKey && !usedElsewhere) {
            deleteR2Keys([oldCoverKey]).catch(e => console.warn("Aviso ao limpar capa antiga no R2:", e));
          }
        }

        setSelectedAlbum(prev => prev ? ({ ...prev, ...payload }) : null);
        setIsModalOpen(false);
        fetchAlbums();
      } else {
        const { data, error } = await supabase.from('albums').insert([{
          ...payload,
          photographer_id: session.user.id,
          share_token: Math.random().toString(36).substring(2, 10),
          ativo: true
        }]).select().single();

        if (error) throw error;
        setCreatedAlbumId(data.id);
        setStep(2);
      }
      
      await fetchAlbums();
    } catch (err: any) { 
      console.error("Erro ao salvar:", err);
      alert(`Erro: ${err.message}`); 
    } finally {
      setSaving(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files || []) as File[];
    const files = rawFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    
    const albumId = createdAlbumId || selectedAlbum?.id;
    if (!albumId) return;

    let startOrdem = 0;
    try {
      const { data: maxOrdemData } = await supabase
         .from('photos')
         .select('ordem')
         .eq('album_id', albumId)
         .order('ordem', { ascending: false })
         .limit(1)
         .maybeSingle();
      if (maxOrdemData && maxOrdemData.ordem !== null && maxOrdemData.ordem !== undefined) {
          startOrdem = maxOrdemData.ordem + 1;
      }
    } catch (err) {
      console.warn("Could not get max ordem", err);
    }

    let currentInFlight = 0;
    let completedCount = 0;
    let nextIndexToStart = 0;
    // Reduzido para 2 para impedir picos de memória e "Out of Memory" (OOM) no navegador
    // especialmente quando a tela desliga e o Garbage Collector para.
    const concurrency = 2;

    await new Promise<void>((resolve) => {
        const processNext = async () => {
            if (nextIndexToStart >= files.length) {
                if (currentInFlight === 0) resolve();
                return;
            }
            const i = nextIndexToStart++;
            const file = files[i];
            const currentOrdem = startOrdem + i;
            currentInFlight++;

            setUploadStatus(`Enviando ${Math.min(completedCount + 1, files.length)}/${files.length}...`);

            try {
                const { originalKey, thumbKey } = await uploadPhotoWithThumbnail(file, albumId, () => {});

                await supabase.from('photos').insert([{
                    album_id: albumId,
                    r2_key_original: originalKey,
                    r2_key_thumbnail: thumbKey,
                    filename: file.name,
                    tamanho_bytes: file.size,
                    ordem: currentOrdem
                }]);
            } catch (err) { 
                console.error("Erro ao subir:", file.name, err); 
            } finally {
                completedCount++;
                currentInFlight--;
                setUploadStatus(`Enviado ${completedCount}/${files.length}`);
                processNext();
            }
        };

        for (let j = 0; j < Math.min(concurrency, files.length); j++) {
            processNext();
        }
    });
    
    setUploadStatus(null);
    if (selectedAlbum) handleManageAlbum(selectedAlbum);
    fetchAlbums();
    if (step === 2) {
      setIsModalOpen(false);
      setStep(1);
    }
  };

  const handleManageAlbum = async (album: Album) => {
    setSelectedAlbum(album);
    setLoadingPhotos(true);
    try {
      let allPhotos: any[] = [];
      let from = 0;
      const step = 1000;
      let hasMore = true;
      
      while (hasMore) {
        const { data, error } = await supabase
          .from('photos')
          .select('*')
          .eq('album_id', album.id)
          .order('filename', { ascending: true })
          .range(from, from + step - 1);
          
        if (error) throw error;
        
        if (data && data.length > 0) {
          allPhotos = [...allPhotos, ...data];
          from += step;
          if (data.length < step) hasMore = false;
        } else {
          hasMore = false;
        }
      }
      
      setAlbumPhotos(allPhotos);
    } catch (err) {
      console.error(err);
    } finally { 
      setLoadingPhotos(false); 
    }
  };

  const openEditModal = () => {
    if (!selectedAlbum) return;
    
    setNewAlbum({
      nome: selectedAlbum.nome || '',
      nome_galeria: selectedAlbum.nome_galeria || '',
      descricao: selectedAlbum.descricao || '',
      categoria: selectedAlbum.categoria || 'Event',
      preco_por_foto: selectedAlbum.preco_por_foto || 15,
      max_selecoes: selectedAlbum.max_selecoes || 50,
      data_evento: selectedAlbum.data_evento || new Date().toISOString().split('T')[0],
      capa_url: selectedAlbum.capa_url || ''
    });
    
    setIsEditing(true);
    setStep(1);
    setIsModalOpen(true);
  };

  const handleDeleteAlbum = async (albumId: string) => {
    if (!confirm("⚠️ Atenção: Isso excluirá o álbum e TODAS as fotos do banco e do R2 permanentemente. Continuar?")) return;
    try {
      setDeleteProgress('Localizando arquivos no R2...');
      const { failed } = await deleteR2Prefix(`albums/${albumId}/`, (deleted, total) => {
        setDeleteProgress(`Removendo arquivos do R2 (${deleted}/${total})...`);
      });

      if (failed.length > 0) {
        throw new Error(`Falha ao remover ${failed.length} arquivos no R2. Tente novamente.`);
      }

      const albumObj = albums.find(a => a.id === albumId) || selectedAlbum;
      if (albumObj?.capa_url) {
        const coverKey = extractR2KeyFromUrl(albumObj.capa_url);
        const usedElsewhere = albums.some(a => a.id !== albumId && a.capa_url === albumObj.capa_url);
        if (coverKey && !usedElsewhere) {
          await deleteR2Keys([coverKey]).catch(e => console.warn("Aviso ao apagar capa no R2:", e));
        }
      }

      setDeleteProgress('Removendo álbum do banco...');
      const { error } = await supabase.from('albums').delete().eq('id', albumId);
      if (error) throw error;
      setAlbums(prev => prev.filter(a => a.id !== albumId));
      setSelectedAlbum(null);
    } catch (err: any) {
      alert("Erro ao excluir: " + err.message);
    } finally {
      setDeleteProgress(null);
    }
  };

  const handleDeletePhoto = async (photo: Photo) => {
    if (!confirm(`Excluir a foto "${photo.filename}" permanentemente do álbum e do R2?`)) return;
    try {
      setDeletingPhotoId(photo.id);
      const keysToDelete = [photo.r2_key_original, photo.r2_key_thumbnail, photo.r2_key_watermarked].filter(Boolean) as string[];
      if (keysToDelete.length > 0) {
        const { failed } = await deleteR2Keys(keysToDelete);
        if (failed.length > 0) {
          throw new Error("Não foi possível remover o arquivo do R2.");
        }
      }
      const { error } = await supabase.from('photos').delete().eq('id', photo.id);
      if (error) throw error;
      setAlbumPhotos(prev => prev.filter(p => p.id !== photo.id));
    } catch (err: any) {
      alert("Erro ao excluir foto: " + err.message);
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const renderMainContent = () => {
    if (selectedAlbum) {
      return (
        <div className="space-y-8 animate-in fade-in duration-500 pb-20">
          <header className="flex flex-col lg:flex-row lg:items-center gap-6">
            <div className="flex items-center gap-4">
              <Button variant="ghost" onClick={() => setSelectedAlbum(null)} className="p-3 rounded-2xl bg-[#0a0a0a] border border-white/5">{ICONS.Back}</Button>
              <div>
                <h2 className="text-3xl font-black text-white tracking-tighter uppercase">{selectedAlbum.nome_galeria}</h2>
                <p className="text-slate-600 text-[10px] font-black uppercase tracking-widest">{albumPhotos.length} Fotos na galeria</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 lg:ml-auto">
               <Button variant="ghost" className="rounded-xl text-[10px] font-black uppercase tracking-widest border border-white/10 text-white" onClick={openEditModal}>
                 {ICONS.Config} <span>Configurações</span>
               </Button>
               <Button variant="ghost" className="rounded-xl text-[10px] font-black uppercase tracking-widest border border-white/10 text-white" onClick={() => fileInputRef.current?.click()}>
                 {ICONS.Plus} <span>Add Fotos</span>
               </Button>
               <Button variant={isCopied ? "secondary" : "primary"} className="rounded-xl px-6" onClick={() => {
                  const url = `${window.location.origin}${window.location.pathname}?gallery=${selectedAlbum.share_token}`;
                  navigator.clipboard.writeText(url).then(() => { setIsCopied(true); setTimeout(() => setIsCopied(false), 2000); });
               }}>
                 {isCopied ? ICONS.Check : ICONS.Share} <span>{isCopied ? "Copiado!" : "Link"}</span>
               </Button>
               <Button variant="ghost" className="rounded-xl text-red-600 hover:bg-red-600/10" onClick={() => handleDeleteAlbum(selectedAlbum.id)}>{ICONS.Delete}</Button>
            </div>
          </header>

          {(uploadStatus || deleteProgress) && (
            <div className="bg-red-600/10 border border-red-600/20 p-6 rounded-2xl flex items-center gap-4 animate-pulse">
              <div className="w-4 h-4 border-2 border-red-600 border-t-transparent rounded-full animate-spin"></div>
              <span className="text-[10px] font-black uppercase text-red-600 tracking-widest">{deleteProgress || uploadStatus}</span>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-6">
            {loadingPhotos ? [1,2,3,4,5,6].map(i => <div key={i} className="aspect-square bg-[#0a0a0a] rounded-2xl animate-pulse border border-white/5"></div>) : albumPhotos.map(photo => (
              <div key={photo.id} className="group relative aspect-square bg-[#0a0a0a] rounded-3xl overflow-hidden border border-white/5">
                <img src={`${R2_CONFIG.publicUrl}/${photo.r2_key_thumbnail}`} className="w-full h-full object-cover" loading="lazy" />
                <button
                  type="button"
                  title="Excluir foto do álbum e do R2"
                  disabled={deletingPhotoId === photo.id}
                  onClick={() => handleDeletePhoto(photo)}
                  className="absolute top-3 right-3 p-2.5 rounded-xl bg-black/80 text-red-500 hover:bg-red-600 hover:text-white opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all border border-white/10 shadow-lg disabled:opacity-50"
                >
                  {ICONS.Delete}
                </button>
              </div>
            ))}
            {albumPhotos.length === 0 && !loadingPhotos && (
              <div className="col-span-full py-20 text-center border-2 border-dashed border-white/5 rounded-[3rem]">
                 <p className="text-slate-700 font-black uppercase text-[10px] tracking-widest">Nenhuma foto encontrada. Clique em "Add Fotos".</p>
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-8 animate-in fade-in duration-500">
        <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tighter uppercase">Meus Álbuns</h2>
            <p className="text-slate-600 font-medium text-sm">Gerencie suas entregas profissionais.</p>
          </div>
          <div className="flex flex-wrap w-full sm:w-auto gap-3">
            {onOpenStorage && (
              <Button variant="ghost" className="flex-1 sm:flex-initial rounded-2xl px-5 py-3.5 font-black text-[10px] uppercase border border-white/10 text-slate-300 hover:text-white" onClick={onOpenStorage}>
                {ICONS.Storage} <span>Limpar R2</span>
              </Button>
            )}
            <Button variant="primary" className="flex-1 sm:flex-initial rounded-2xl px-6 py-3.5 font-black text-[10px] uppercase shadow-2xl" onClick={handleOpenCreateModal}>
              {ICONS.Plus} <span>Criar Galeria</span>
            </Button>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {loading ? [1,2,3].map(i => <div key={i} className="aspect-video bg-[#0a0a0a] rounded-[2.5rem] animate-pulse border border-white/5"></div>) : albums.map((album) => (
            <div key={album.id} className="bg-[#0a0a0a] border border-white/5 rounded-[2.5rem] overflow-hidden group hover:border-red-600/30 transition-all shadow-3xl">
               <div className="aspect-video relative overflow-hidden bg-black/50">
                  {album.capa_url ? <img src={album.capa_url} className="w-full h-full object-cover opacity-60 group-hover:scale-110 transition-transform duration-700" /> : <div className="w-full h-full flex items-center justify-center text-slate-800 font-black text-[10px] uppercase tracking-widest">SEM CAPA</div>}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] to-transparent"></div>
                  <div className="absolute bottom-6 left-8 pr-4">
                     <h3 className="text-xl font-black text-white uppercase tracking-tighter truncate">{album.nome_galeria}</h3>
                  </div>
               </div>
               <div className="p-8">
                  <Button variant="ghost" className="w-full rounded-2xl text-[10px] font-black uppercase tracking-widest border border-white/5" onClick={() => handleManageAlbum(album)}>Gerenciar Galeria</Button>
               </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      {renderMainContent()}
      <input type="file" multiple hidden ref={fileInputRef} onChange={handleFileSelect} accept="image/*" />
      <input type="file" hidden ref={capaInputRef} onChange={handleCapaUpload} accept="image/*" />

      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/95 backdrop-blur-xl animate-in fade-in duration-300">
          <div className="bg-[#0a0a0a] border border-white/5 w-full max-w-3xl rounded-[3rem] p-12 shadow-3xl relative overflow-y-auto max-h-[90vh]">
             <button onClick={() => setIsModalOpen(false)} className="absolute top-10 right-10 text-slate-500 hover:text-white transition-colors">{ICONS.Back}</button>
             
             {step === 1 ? (
               <div className="space-y-10">
                 <div>
                   <h3 className="text-3xl font-black text-white uppercase tracking-tighter">{isEditing ? 'Configurações do Álbum' : 'Criar Novo Álbum'}</h3>
                   <p className="text-slate-600 text-xs font-bold mt-2 uppercase tracking-widest">Ajuste os detalhes e a aparência da galeria.</p>
                 </div>
                 
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                   <div className="space-y-6">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">Imagem de Capa (Destaque)</label>
                        <div 
                          className="aspect-video bg-black rounded-3xl border border-white/5 flex flex-col items-center justify-center cursor-pointer overflow-hidden relative group hover:border-red-600/30 transition-colors"
                          onClick={() => capaInputRef.current?.click()}
                        >
                          {newAlbum.capa_url ? <img src={newAlbum.capa_url} className="w-full h-full object-cover" /> : (
                             <div className="flex flex-col items-center gap-2 text-slate-700 group-hover:text-red-600 transition-colors">
                                <div className="p-3 bg-white/5 rounded-2xl">{ICONS.Photo}</div>
                                <span className="text-[9px] font-black uppercase tracking-widest">Upload Capa</span>
                             </div>
                          )}
                          {uploadingCapa && <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-3">
                             <div className="w-6 h-6 border-2 border-red-600 border-t-transparent rounded-full animate-spin"></div>
                             <span className="text-[8px] font-black text-red-600 uppercase tracking-widest">Subindo...</span>
                          </div>}
                        </div>
                      </div>
                      
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">Descrição / Convite</label>
                        <textarea 
                          placeholder="Uma mensagem de boas-vindas para o seu cliente..." 
                          className="w-full bg-black border border-white/5 rounded-2xl px-6 py-4 text-white font-bold text-sm outline-none focus:ring-1 focus:ring-red-600/40 h-28 resize-none" 
                          value={newAlbum.descricao} 
                          onChange={e => setNewAlbum({...newAlbum, descricao: e.target.value})}
                        />
                      </div>
                   </div>

                   <div className="space-y-6">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">Título da Galeria (Cliente vê isso)</label>
                        <input type="text" placeholder="Ex: Casamento de Maria & João" className="w-full bg-black border border-white/5 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:ring-1 focus:ring-red-600/40" value={newAlbum.nome_galeria} onChange={e => setNewAlbum({...newAlbum, nome_galeria: e.target.value, nome: e.target.value})} />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                         <div className="space-y-2">
                           <label className="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">Preço Extra (R$)</label>
                           <input type="number" className="w-full bg-black border border-white/5 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:ring-1 focus:ring-red-600/40" value={newAlbum.preco_por_foto} onChange={e => setNewAlbum({...newAlbum, preco_por_foto: parseFloat(e.target.value)})} />
                         </div>
                         <div className="space-y-2">
                           <label className="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">Limite Seleção</label>
                           <input type="number" className="w-full bg-black border border-white/5 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:ring-1 focus:ring-red-600/40" value={newAlbum.max_selecoes} onChange={e => setNewAlbum({...newAlbum, max_selecoes: parseInt(e.target.value)})} />
                         </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-1">Data da Entrega</label>
                        <input type="date" className="w-full bg-black border border-white/5 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:ring-1 focus:ring-red-600/40" value={newAlbum.data_evento} onChange={e => setNewAlbum({...newAlbum, data_evento: e.target.value})} />
                      </div>
                   </div>
                 </div>
                 
                 <Button variant="primary" className="w-full py-6 rounded-3xl font-black uppercase text-xs shadow-2xl shadow-red-900/40" onClick={handleSaveAlbum} isLoading={saving}>
                    {isEditing ? 'Salvar Alterações' : 'Criar Álbum e Continuar'}
                 </Button>
               </div>
             ) : (
               <div className="text-center py-20 space-y-10">
                 <div className="w-24 h-24 bg-red-600/10 rounded-full flex items-center justify-center mx-auto text-red-600 border border-red-600/20">{ICONS.Photo}</div>
                 <div>
                   <h3 className="text-3xl font-black text-white uppercase tracking-tighter">Álbum Criado!</h3>
                   <p className="text-slate-600 text-xs font-bold mt-2 uppercase tracking-widest">O ambiente está pronto. Agora selecione as fotos do seu computador.</p>
                 </div>
                 <Button variant="primary" className="w-full py-6 rounded-3xl font-black uppercase text-xs" onClick={() => fileInputRef.current?.click()} isLoading={!!uploadStatus}>
                   {uploadStatus || 'Escolher Fotos'}
                 </Button>
               </div>
             )}
          </div>
        </div>
      )}
    </>
  );
};

export default Albums;
