// En fil fra en annen app som kom mens du var logget ut. Den åpnes når du har logget inn.
let fil: { uri: string; navn?: string } | null = null;
export const settVentende = (f: { uri: string; navn?: string } | null) => { fil = f; };
export const taVentende = () => { const f = fil; fil = null; return f; };

// En fil Skjold Drive ba appen åpne (`<skjema>://fil?id=…`, app/fil.tsx) mens du var logget ut.
let åpning: { id: string; server: string; navn: string } | null = null;
export const settVentendeÅpning = (f: typeof åpning) => { åpning = f; };
export const taVentendeÅpning = () => { const f = åpning; åpning = null; return f; };
