import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="font-display text-3xl font-bold">Olimpo Club · demonstração</h1>
      <ul className="mt-6 space-y-2 text-blue underline">
        <li><Link href="/navalha">Navalha</Link></li>
        <li><Link href="/porto">Porto</Link></li>
        <li><Link href="/login">Painel (login)</Link></li>
      </ul>
    </main>
  );
}
