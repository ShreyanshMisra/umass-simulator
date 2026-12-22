declare module 'virtual:world-files' {
  /** Served path of each baked world file, relative to the site base. Empty in development. */
  export const worldFiles: Record<string, string>;
}
