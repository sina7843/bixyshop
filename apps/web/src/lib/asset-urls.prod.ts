// Production has no fixtures: only the images the pages themselves name (state art, icons, the game placeholder).
export default import.meta.glob<string>(['@/assets/img/{States,Icons}/*.{avif,webp,png}', '@/assets/img/Banners/game-placeholder-*'], {
  eager: true,
  query: '?url',
  import: 'default',
})
