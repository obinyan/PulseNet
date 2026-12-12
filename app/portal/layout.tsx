import { StoreProvider } from "@/lib/store";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <StoreProvider accountData={false}>{children}</StoreProvider>;
}
