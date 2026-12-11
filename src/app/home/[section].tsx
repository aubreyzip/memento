import { useLocalSearchParams } from 'expo-router';

import { DashboardSectionScreen } from '@/features/home/dashboard-section-screen';

export default function DashboardSectionRoute() {
  const { section } = useLocalSearchParams<{ section: string }>();
  return <DashboardSectionScreen section={section} />;
}
