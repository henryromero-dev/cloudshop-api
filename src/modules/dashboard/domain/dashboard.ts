export interface DashboardStats {
  products: number;
  categories: number;
  customers: number;
  orders: number;
  revenue: number;
  lowStockVariants: number;
}

export const LOW_STOCK_THRESHOLD = 10;

export abstract class DashboardRepository {
  public abstract getStats(): Promise<DashboardStats>;
}
