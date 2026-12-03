import Nav from "@/components/Nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <main className="max-w-[1600px] mx-auto px-4 py-5">{children}</main>
    </>
  );
}
