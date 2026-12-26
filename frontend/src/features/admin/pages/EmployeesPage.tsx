import { PageHeader } from '@/components/PageHeader';
import { ModuleTabs } from '@/components/ModuleTabs';
import React, { useEffect } from 'react';
import { useUrlTab } from '@/hooks/useUrlTab';
import { useQuery } from '@tanstack/react-query';
import { Users, BarChart2, GitBranch } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { usePresence } from '@/hooks/usePresence';
import { usePlants } from '@/hooks/usePlants';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AssetsWorkbenchBar } from '@/components/workbench/AssetsWorkbenchBar';
import { StaffTab } from '../employees/tabs/StaffTab';
import { KpiTab } from '../employees/tabs/KpiTab';
import { OrgChartTab } from '../employees/tabs/OrgChartTab';
import { StaffMember, getPresence } from '../employees/types';

import { useStaff, useAllUserRoles } from '@/data/hooks/useStaff';

const EMPLOYEE_TABS = ['staff', 'kpi', 'org-chart'] as const;

export default function EmployeesPage() {
  // "info" is this tab's old name; old links and bookmarks still land on it.
  const [tab, setTab] = useUrlTab('tab', EMPLOYEE_TABS, 'staff', { aliases: { info: 'org-chart' } });

  const { data: plants = [] } = usePlants();
  const { data: staffData = [], isLoading, error, refetch } = useStaff();
  const staff = staffData as StaffMember[];
  const { data: roles = [] } = useAllUserRoles();

  return (
    <div className="space-y-4">
      <PageHeader title="Employees" />
      <AssetsWorkbenchBar activeSection="employees" />

      {error && <p role="alert">Couldn’t load staff. <button className="underline" onClick={() => void refetch()}>Retry</button></p>}
      {isLoading && <p role="status">Loading staff…</p>}
      <Tabs value={tab} onValueChange={setTab}>
        <ModuleTabs label="People" items={[
          { value: 'staff', label: 'Staff', count: staff.length },
          { value: 'kpi', label: 'KPI' },
          { value: 'org-chart', label: 'Org chart' },
        ]} />
        <TabsContent value="staff" className="mt-3"><StaffTab /></TabsContent>
        <TabsContent value="kpi" className="mt-3">
          <KpiTab staff={staff} roles={roles} plants={plants} />
        </TabsContent>
        <TabsContent value="org-chart" className="mt-3"><OrgChartTab /></TabsContent>
      </Tabs>
    </div>
  );
}
