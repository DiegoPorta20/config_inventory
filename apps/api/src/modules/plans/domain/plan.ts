/** A subscription plan. A null limit means unlimited. */
export interface Plan {
  id: number;
  name: string;
  description: string | null;
  priceMonthlyPen: number;
  maxUsers: number | null;
  maxProducts: number | null;
  isActive: boolean;
  /** How many companies are on this plan right now. */
  companyCount: number;
  createdAt: Date;
  updatedAt: Date;
}
