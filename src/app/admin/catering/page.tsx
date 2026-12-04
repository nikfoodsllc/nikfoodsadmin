import { Suspense } from 'react';
import CateringPage from './components/CateringPage';

export default function Page() {
  return (
    <Suspense>
      <CateringPage />
    </Suspense>
  );
}
