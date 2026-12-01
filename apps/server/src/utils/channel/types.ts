export type RequestOptions = { signal?: AbortSignal };
export type VendorKind = "language" | "media";
export type Vendor = { id: string; name: string; description: string; updateTime: number; version?: string };
export type VendorSource = Vendor & { source: string };

export interface Channel {
  getVendors(kind: VendorKind, options?: RequestOptions): Promise<Vendor[]>;
  getVendorSource(id: string, kind: VendorKind, options?: RequestOptions): Promise<VendorSource>;
}
