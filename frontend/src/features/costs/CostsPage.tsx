import { ModuleTabs } from '@/components/ModuleTabs';
import { useUrlTab } from '@/hooks/useUrlTab';
import { useAuth } from '@/hooks/useAuth';
import { usePermission } from '@/hooks/usePermission';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/PageHeader';
import { ReviewWorkbenchBar } from '@/components/workbench/ReviewWorkbenchBar';
import { BudgetTab } from './components/BudgetTab';
import { FiltersTab } from './tabs/FiltersTab';
import { ChemicalPrices } from './tabs/ChemicalPrices';
import { Rollup } from './tabs/Rollup';
import { Power } from './tabs/Power';
import { Compare } from './tabs/Compare';
import { BarChart2, Zap, TrendingUp, FlaskConical, Layers, DollarSign } from 'lucide-react';

const COSTS_TABS = ['rollup', 'power', 'compare', 'prices', 'filters'] as const;
const COSTS_TABS_WITH_BUDGET = [...COSTS_TABS, 'budget'] as const;

export default function Costs() {

  const canViewBudget = usePermission('costs', 'budget');
  // Budget is permission-gated: without it, the Dashboard's ?tab=budget link
  // opens Rollup instead of an empty page.
  const [tab, setTab] = useUrlTab('tab', canViewBudget ? COSTS_TABS_WITH_BUDGET : COSTS_TABS, 'rollup');

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-10" data-testid="costs-page">
      <PageHeader title="Costs and tariffs" />
      <ReviewWorkbenchBar activeSection="costs" />

      <Tabs value={tab} onValueChange={setTab}>
        <ModuleTabs label="Costs" items={[
          { value: 'rollup', label: 'Summary' },
          { value: 'power', label: 'Power' },
          { value: 'compare', label: 'Compare' },
          { value: 'prices', label: 'Chemical prices' },
          { value: 'filters', label: 'Filters' },
          ...(canViewBudget ? [{ value: 'budget', label: 'Budget' }] : []),
        ]} />

        <TabsContent value="rollup" className="mt-4"><Rollup /></TabsContent>
        <TabsContent value="power" className="mt-4"><Power /></TabsContent>
        <TabsContent value="compare" className="mt-4"><Compare /></TabsContent>
        <TabsContent value="prices" className="mt-4"><ChemicalPrices /></TabsContent>
        <TabsContent value="filters" className="mt-4"><FiltersTab /></TabsContent>
        {canViewBudget && <TabsContent value="budget" className="mt-4"><BudgetTab /></TabsContent>}
      </Tabs>
    </div>
  );
}
