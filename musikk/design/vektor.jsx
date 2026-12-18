import React from 'react';
export default function Svg({accessible,...props}){return <svg {...props}/>}
export const Rect=props=><rect {...props}/>,Path=props=><path {...props}/>,Circle=props=><circle {...props}/>;
export const Defs=props=><defs {...props}/>,LinearGradient=props=><linearGradient {...props}/>,Stop=props=><stop {...props}/>;
export const SvgXml=()=>null;
export const Ellipse=props=><ellipse {...props}/>,Pattern=props=><pattern {...props}/>;
export const RadialGradient=({rx,ry,...props})=><radialGradient r={rx} {...props}/>;
