// Owner-only Steel Blue for revealed report content. Keep paper, main cards,
// CTA pink and status semantics in the existing app palette.
export const detailColors={fill:'#2D4563',border:'#587493',text:'#EDF5FF',muted:'#CEDDED',danger:'#FF9AB0',ownerName:'#A9D2FF'} as const;
export const detailSurface={backgroundColor:detailColors.fill,borderColor:detailColors.border,borderWidth:1,borderRadius:11} as const;
