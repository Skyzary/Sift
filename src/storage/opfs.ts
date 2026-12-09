export default class OPFSStorage {
  private rootPromise: Promise<FileSystemDirectoryHandle>;

  constructor() {
    this.rootPromise = navigator.storage.getDirectory();
  }

  async saveFile(
    fileName: string,
    data: string | Blob | BufferSource,
  ): Promise<File> {
    const root = await this.rootPromise;
    const fileHandle = await root.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(data);
      await writable.close();
      return await fileHandle.getFile();
    } catch (error) {
      await writable.abort();
      throw error;
    }
  }

  async readFile(fileName: string): Promise<File | null> {
    const root = await this.rootPromise;
    try {
      const fileHandle = await root.getFileHandle(fileName);
      return await fileHandle.getFile();
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotFoundError") {
        return null;
      }
      throw error;
    }
  }

  async updateFile(
    fileName: string,
    data: string | Blob | BufferSource,
  ): Promise<void> {
    const root = await this.rootPromise;
    const fileHandle = await root.getFileHandle(fileName, { create: false });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(data);
      await writable.close();
    } catch (error) {
      await writable.abort();
      throw error;
    }
  }

  async deleteFile(fileName: string): Promise<boolean> {
    const root = await this.rootPromise;
    try {
      await root.removeEntry(fileName);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotFoundError") {
        return false;
      }
      throw error;
    }
  }

  async listFiles(): Promise<string[]> {
    const root = await this.rootPromise;
    const files: string[] = [];
    for await (const [name, handle] of root.entries()) {
      if (handle.kind === "file") {
        files.push(name);
      }
    }
    return files;
  }

  async exists(fileName: string): Promise<boolean> {
    const root = await this.rootPromise;
    try {
      await root.getFileHandle(fileName);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotFoundError") {
        return false;
      }
      throw error;
    }
  }
}
