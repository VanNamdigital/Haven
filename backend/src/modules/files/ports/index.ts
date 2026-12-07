/**
 * Drive Core ports exposed to higher layers.
 *
 * Business capabilities should import these contracts instead of the
 * FilesService compatibility facade or File/FileVersion ORM entities.
 */
export * from './file-read.port';
export * from './file-reference.port';
