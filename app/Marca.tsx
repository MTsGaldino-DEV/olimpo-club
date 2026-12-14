import { Crown } from "lucide-react";
import Link from "next/link";

export const Marca = () => (
  <Link href="/" className="inline-flex items-center gap-2 font-display text-xl font-extrabold">
    <Crown aria-hidden className="size-6" />
    Olimpo Club
  </Link>
);
