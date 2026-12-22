import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../Trykk';
import { colors } from '../../theme';
import { Glass, hasLiquidGlass } from '../Glass';
import { Icon, type IconName } from '../Icon';
import { T } from '../ui';

// Verktøyraden øverst til høyre i visningen på brede skjermer (web på PC og Mac, iPad liggende):
// runde ikonknapper i én glasskapsel. Hold musa over en knapp for å se hva den gjør og hvilken tast som gjør det samme.
// Hjelpeteksten ligger utenfor glasset, så den ikke klippes bort. På iOS 26 er det kapselglasset som svarer på trykket.

export type Verktoy = {
  id: string; icon: IconName; label: string; tast?: string; onPress: () => void;
  aktiv?: boolean; color?: string; fill?: string; dempet?: boolean;
};

const W = 42;
const GAP = 2;
const PAD = 5;

export function Verktoyrad({ verktoy }: { verktoy: Verktoy[] }) {
  const [over, setOver] = useState<number | null>(null);
  if (Platform.OS === 'web') return <div className="webTools">
    <style>{`
      .bildePil{display:grid;place-items:center;cursor:pointer;padding:0;border:0;border-radius:50%;width:44px;height:44px;background:#201c20c9;color:white;font:400 23px/1 BilderSymbols}
      .bildePil.retur{width:52px;height:52px;color:#f7e9e5;background:#342e2d;font-variation-settings:'wght' 470;box-shadow:0 2px 4px #0003,0 5px 14px #0002}
      .bildePil.forrige,.bildePil.neste{position:absolute;top:50%;transform:translateY(-50%);z-index:1}
      .bildePil.forrige{left:20px}.bildePil.neste{right:20px}
      .bildePil:hover{box-shadow:inset 0 0 0 40px #ffffff16}
      @media(max-width:700px){.bildePil.forrige{left:5px}.bildePil.neste{right:5px}}
      @media(max-width:490px){.bildePil.retur{width:44px;height:44px}}
      .webTools{display:flex;background:#342e2d;gap:4px;padding:8px;border-radius:36px;box-shadow:0 4px 18px #0005}
      .webTools button{border:0;background:none;border-radius:50%;height:44px;width:44px;display:grid;place-items:center;cursor:pointer}
      .webTools i{font:400 23px/1 BilderSymbols;font-variation-settings:'wght' 470;color:#f7e9e5}.webTools .edit i{color:#55200f}
      @media(max-width:490px){.webTools{padding:4px;gap:0}.webTools button,.webTools .edit{width:min(42px,12vw)}.webTools .delete:before{display:none}}
      .webTools button:hover,.webTools .active{background:#ffffff26}
      .webTools button[aria-expanded=true]{background:#65392e}.webTools button[aria-expanded=true] i{color:#ffb49f}
      .webTools button:disabled{opacity:.45;cursor:default}
      .webTools .edit,.webTools .edit:hover{background:#ffb49f;border-radius:16px;width:54px}
      .webTools .delete{position:relative;margin-left:8px}
      .webTools .delete:before{content:'';position:absolute;left:-6px;top:9px;height:26px;border-left:1px solid #fff4}
    `}</style>
    {verktoy.filter(v => v.id !== 'zoom' && v.id !== 'favoritt').map(v =>
      <button key={v.id} aria-haspopup={v.id === 'mer' ? 'menu' : undefined} aria-expanded={v.id === 'mer' ? !!v.aktiv : undefined} aria-label={v.label} title={v.label + (v.tast ? ' (' + v.tast + ')' : '')}
        className={v.id === 'rediger' ? 'edit' : v.id === 'slett' ? 'delete' : v.aktiv ? 'active' : ''}
        onClick={v.onPress} disabled={v.dempet}><i aria-hidden>{({del:'share',rediger:'tune',info:'info',slett:'delete',mer:'more_horiz'} as Record<string,string>)[v.id] ?? 'more_horiz'}</i></button>)}
  </div>;
  const vist = over !== null ? verktoy[over] : null;
  return (
    <View>
      <Glass interactive style={s.kapsel}>
        <View style={s.rad}>
          {verktoy.map((v, i) => (
            <Pressable
              key={v.id}
              onPress={v.onPress}
              onHoverIn={() => setOver(i)}
              onHoverOut={() => setOver((o) => (o === i ? null : o))}
              accessibilityRole="button"
              accessibilityLabel={v.tast ? `${v.label} (${v.tast})` : v.label}
              accessibilityState={{ selected: v.aktiv }}
              trykk={!hasLiquidGlass}
              style={(p) => [s.knapp, ((p as { hovered?: boolean }).hovered || (p.pressed && !hasLiquidGlass)) && s.over, v.aktiv && s.aktiv]}
            >
              <View style={[s.ikon, over === i && s.ikonOver]}>
                <Icon name={v.icon} size={20} color={v.aktiv ? colors.accent : v.color ?? (v.dempet ? 'rgba(242,242,238,0.4)' : over === i ? '#fff' : 'rgba(255,255,255,0.86)')} fill={v.fill} />
              </View>
            </Pressable>
          ))}
        </View>
      </Glass>
      {vist ? (
        <View pointerEvents="none" style={[s.hjelpPlass, { left: PAD + over! * (W + GAP) + W / 2 - 80 }]}>
          <View style={s.hjelp}>
            <T size={12} weight="medium" color="#fff" numberOfLines={1}>{vist.label}</T>
            {vist.tast ? <View style={s.tast}><T size={11} mono color="rgba(242,242,238,0.8)">{vist.tast}</T></View> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  kapsel: { height: W + PAD * 2 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: GAP, height: W + PAD * 2, paddingHorizontal: PAD },
  knapp: { width: W, height: W, borderRadius: W / 2, alignItems: 'center', justifyContent: 'center' },
  // Musa over: lys bakgrunn, tynn kant og litt større ikon, så det er tydelig hva som trykkes.
  over: { backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  ikon: { transitionProperty: 'transform', transitionDuration: '120ms' } as object,
  ikonOver: { transform: [{ scale: 1.1 }] },
  aktiv: { backgroundColor: 'rgba(224,112,90,0.16)' },
  hjelpPlass: { position: 'absolute', top: W + PAD * 2 + 8, width: 160, alignItems: 'center' },
  hjelp: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 28, borderRadius: 8, backgroundColor: 'rgba(20,20,21,0.94)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  tast: { paddingHorizontal: 5, height: 18, minWidth: 18, borderRadius: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
});

/** Fra denne bredden får visningen verktøyrad øverst og fast infopanel (web på PC og Mac, iPad liggende). */
export const BRED_VISNING = 900;
/** Bredden på infopanelet på brede skjermer. */
export const INFO_BREDDE = 380;
const INFO_NOKKEL = 'bilder.visning.info';

/** Om infopanelet skal være åpent (huskes). Synkront på web, ellers ja til appen har lest valget. */
export function infoValgNa(): boolean {
  if (Platform.OS !== 'web') return true;
  try {
    const v = globalThis.localStorage?.getItem(INFO_NOKKEL);
    return v === null || v === undefined ? true : v === 'true';
  } catch { return true; }
}
export { INFO_NOKKEL };
