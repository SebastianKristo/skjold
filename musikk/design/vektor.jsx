import React from 'react';
export default function Svg({accessible,...props}){return <svg {...props}/>}
export const Rect=props=><rect {...props}/>,Path=props=><path {...props}/>,Circle=props=><circle {...props}/>;
export const Defs=props=><defs {...props}/>,LinearGradient=props=><linearGradient {...props}/>,Stop=props=><stop {...props}/>;
export const SvgXml=()=>null;
