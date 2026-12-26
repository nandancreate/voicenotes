import { HomeWeekView } from '@/components/HomeWeekView';

interface HomePageProps {
  searchParams: Promise<{ empty?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const { empty } = await searchParams;
  return <HomeWeekView initialEmpty={empty === '1'} />;
}
