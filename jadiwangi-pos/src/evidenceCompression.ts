// Keep receipts legible before reducing size further. Target a small JPEG
// and never upscale a small existing photo. Retry against the original.
export const MAX_COMPRESSED_EVIDENCE_BYTES=400*1024;
export const evidenceCompressionSteps=[{maxEdge:1280,quality:.70},{maxEdge:1280,quality:.55},{maxEdge:1024,quality:.52},{maxEdge:900,quality:.46},{maxEdge:800,quality:.42}] as const;
export function evidenceResize(width:number,height:number,maxEdge:number):{width:number}|{height:number}|null{
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return {width:maxEdge};
 if(Math.max(width,height)<=maxEdge)return null;
 return width>=height?{width:maxEdge}:{height:maxEdge};
}
