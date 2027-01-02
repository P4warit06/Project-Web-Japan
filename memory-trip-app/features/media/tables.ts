/** All tables whose rows have files in the storage: photos and pictures of tickets, in the book and in the bin. On its own,
 *  because the backup needs it without the rest of the app. tests/deletion.test.ts asks the database if one is missing. */
export const TABLES_WITH_FILES = ["MediaAsset", "BinPhoto", "Ticket", "BinTicket"] as const;
export type TableWithFiles = (typeof TABLES_WITH_FILES)[number];
