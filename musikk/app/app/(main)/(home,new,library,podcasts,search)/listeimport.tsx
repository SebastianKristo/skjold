import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { bumpLibrary } from '../../../src/libraryVersion';
import { api } from '../../../src/api';
import { Screen } from '../../../src/components/Screen';
import { Pressable } from '../../../src/components/Trykk';
import { T } from '../../../src/components/ui';
import { useFarger } from '../../../src/tema';

export default function Listeimport() {
  const c = useFarger();
  const [links,setLinks] = useState<{name:string;link:string}[]>([]);
  const [link, setLink] = useState('');
  const [job,setJob] = useState<Awaited<ReturnType<typeof api.listeimport>>>();
  const [error,setError] = useState('');
  const [run,start] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function check(first = false) {
      try {
        const next = await api.listeimport(first && run ? link.trim() : undefined);
        if (!active) return;
        setJob(next);
        if (next.links) setLinks(next.links);
        if (next.result?.added && (run || !first)) bumpLibrary();
        if (next.busy) timer = setTimeout(check,1200);
      } catch (e) {
        if (active) { setError(e instanceof Error ? e.message : 'Kontroller tilkoblingen'); setJob({ busy:false, count:0 }); }
      }
    }
    void check(true);
    return () => { active = false; clearTimeout(timer); };
  },[run]);
  const busy = !job || job.busy;
  const result = job?.result;
  return <Screen back title="Importer spilleliste">
    <View style={{ padding:20, width:'100%', maxWidth:620, alignSelf:'center', gap:16 }}>
      <T weight="bold" size={24}>Spotify og YouTube</T>
      <T color={c.textDim}>Lim inn en Spotify-liste du eier eller en offentlig YouTube-liste. Vi finner sangene i det høyest prioriterte skrivbare biblioteket ditt.</T>
      <TextInput accessibilityLabel="Lenke til spilleliste" value={link} onChangeText={setLink} editable={!busy}
        autoCapitalize="none" autoCorrect={false} placeholder="Lenke til spilleliste" placeholderTextColor={c.textDim}
        style={{color:c.text, borderWidth:1, borderColor:c.textDim, padding:15, borderRadius:16, fontSize:16}} />
      <Pressable accessibilityRole="button" disabled={busy || !link.trim()} onPress={() => { setError(''); setJob(undefined); start(v=>v+1); }}
        style={{backgroundColor:c.accent, opacity:busy || !link.trim() ? 0.6 : 1, borderRadius:28, padding:15, alignItems:'center'}}>
        <T weight="bold" color="#101010">{busy ? job?.total ? `Sjekker ${job.count} av ${job.total}` : 'Henter liste …' : 'Importer eller synkroniser'}</T>
      </Pressable>
      <T color={c.textDim}>Bruk samme lenke igjen for å legge til nye treff. Ingenting slettes eller flyttes. Bare metadata hentes fra tjenesten.</T>
      {error || job?.error ? <T accessibilityLiveRegion="polite">{error || job?.error}</T> : null}
      {links.length ? <T weight="bold" size={20}>Synkroniser igjen</T> : null}
      {links.map(item => <Pressable key={item.link} disabled={busy} accessibilityRole="button"
        onPress={() => {setLink(item.link); setError(''); setJob(undefined); start(v=>v+1);}}
        style={{paddingVertical:12,borderTopWidth:1,borderColor:`rgba(${c.blekk},0.14)`}}>
        <T weight="semibold">{item.name}</T>
        <T color={c.textDim}>{item.link.includes('spotify.com') ? 'Spotify' : 'YouTube'} · Legg til nye treff</T>
      </Pressable>)}
      {result ? <>
        <T weight="bold" size={20}>{result.name}</T>
        <T>{result.added} lagt til i {result.source} · {result.missing.length} uten entydig treff</T>
        {result.missing.slice(0,50).map((x,i)=><T key={i} color={c.textDim}>{x}</T>)}
        {result.missing.length > 50 ? <T>Viser de første 50.</T> : null}
      </> : null}
    </View>
  </Screen>;
}
