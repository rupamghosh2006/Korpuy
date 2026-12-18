import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function PayRedirectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  redirect(`/b/${encodeURIComponent(slug)}?pay=1`);
}
