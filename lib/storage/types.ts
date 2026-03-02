export type StoredFileResult = {
  location: string;
  key: string;
  driver: "local" | "s3";
};

export type StorageDriver = {
  storeFile(file: File, prefix?: string): Promise<StoredFileResult>;
};
