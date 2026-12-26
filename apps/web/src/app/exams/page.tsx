import { ExamsView } from '@/components/ExamsView';

interface ExamsPageProps {
  searchParams: Promise<{ empty?: string }>;
}

export default async function ExamsPage({ searchParams }: ExamsPageProps) {
  const { empty } = await searchParams;
  return <ExamsView initialEmpty={empty === '1'} />;
}
