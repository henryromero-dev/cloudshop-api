/** Reference data: the same rows as migration `0020_referencias_es`. A new or renamed value also needs a migration. */
export const COLORS = [
  { code: 'BLK', name: 'Negro', hex: '#212529' },
  { code: 'WHT', name: 'Blanco', hex: '#f5f5f5' },
  { code: 'GRY', name: 'Gris', hex: '#9e9e9e' },
  { code: 'RED', name: 'Rojo', hex: '#d62828' },
  { code: 'WIN', name: 'Vinotinto', hex: '#722f37' },
  { code: 'PNK', name: 'Rosado', hex: '#f48fb1' },
  { code: 'FUC', name: 'Fucsia', hex: '#e6177e' },
  { code: 'PUR', name: 'Morado', hex: '#6a1b9a' },
  { code: 'LIL', name: 'Lila', hex: '#c9a7ff' },
  { code: 'BLU', name: 'Azul', hex: '#1e63d0' },
  { code: 'NVY', name: 'Azul marino', hex: '#1d3557' },
  { code: 'SKY', name: 'Celeste', hex: '#81d4fa' },
  { code: 'GRN', name: 'Verde', hex: '#2e7d32' },
  { code: 'OLV', name: 'Verde oliva', hex: '#6b705c' },
  { code: 'YLW', name: 'Amarillo', hex: '#ffd60a' },
  { code: 'ORG', name: 'Naranja', hex: '#f77f00' },
  { code: 'BEI', name: 'Beige', hex: '#d9c7a7' },
  { code: 'SND', name: 'Arena', hex: '#e9c46a' },
  { code: 'BRN', name: 'Marrón', hex: '#6d4c41' },
  { code: 'CRM', name: 'Crema', hex: '#fff3d6' },
  { code: 'GLD', name: 'Dorado', hex: '#c9a227' },
  { code: 'SLV', name: 'Plateado', hex: '#c0c6cc' },
  { code: 'MUL', name: 'Multicolor', hex: '#b0a8b9' },
];

export const SIZES = [
  { code: 'XS', name: 'Extra pequeña', sortOrder: 0 },
  { code: 'S', name: 'Pequeña', sortOrder: 1 },
  { code: 'M', name: 'Mediana', sortOrder: 2 },
  { code: 'L', name: 'Grande', sortOrder: 3 },
  { code: 'XL', name: 'Extra grande', sortOrder: 4 },
  { code: 'XXL', name: 'Doble extra grande', sortOrder: 5 },
  { code: 'ÚNICA', name: 'Talla única', sortOrder: 6 },
];

export const GENDERS = [
  { code: 'F', name: 'Mujer' },
  { code: 'M', name: 'Hombre' },
];

export const CATEGORIES = [
  { code: 'TSH', name: 'T-Shirts', description: 'Everyday tees in soft cotton.', image: 'assets/public/img/men-collection01.jpg', featured: true },
  { code: 'HOO', name: 'Hoodies', description: 'Warm and relaxed layers.', image: 'assets/public/img/men-collection.jpg', featured: true },
  { code: 'DRS', name: 'Dresses', description: 'Light dresses for every occasion.', image: 'assets/public/img/women-collection.jpg', featured: true },
  { code: 'JNS', name: 'Jeans', description: 'Durable denim cuts.', image: null, featured: false },
  { code: 'ACC', name: 'Accessories', description: 'Caps, scarves and more.', image: null, featured: false },
  { code: 'SHO', name: 'Shoes', description: 'Sneakers and boots.', image: null, featured: false },
];

export interface ProductTemplate {
  code: string;
  name: string;
  brand: string;
  gender: 'M' | 'F';
  category: string;
  basePrice: number;
  discount: number;
  colors: string[];
  featured: boolean;
  isNew: boolean;
  published: boolean;
}

export const PRODUCTS: ProductTemplate[] = [
  { code: 'P01', name: 'Classic Crew Tee', brand: 'Nimbus', gender: 'M', category: 'TSH', basePrice: 19, discount: 0, colors: ['BLK', 'WHT', 'NVY'], featured: true, isNew: false, published: true },
  { code: 'P02', name: 'Slim Fit Tee', brand: 'Nimbus', gender: 'M', category: 'TSH', basePrice: 22, discount: 10, colors: ['OLV', 'SND'], featured: true, isNew: true, published: true },
  { code: 'P03', name: 'Oversized Tee', brand: 'Cirrus', gender: 'F', category: 'TSH', basePrice: 24, discount: 0, colors: ['WHT', 'RED'], featured: false, isNew: true, published: true },
  { code: 'P04', name: 'Cloud Hoodie', brand: 'Cirrus', gender: 'M', category: 'HOO', basePrice: 49, discount: 15, colors: ['BLK', 'NVY'], featured: true, isNew: false, published: true },
  { code: 'P05', name: 'Zip Hoodie', brand: 'Stratus', gender: 'F', category: 'HOO', basePrice: 54, discount: 0, colors: ['SND', 'OLV'], featured: false, isNew: true, published: true },
  { code: 'P06', name: 'Summer Dress', brand: 'Aurora', gender: 'F', category: 'DRS', basePrice: 62, discount: 20, colors: ['RED', 'WHT'], featured: true, isNew: true, published: true },
  { code: 'P07', name: 'Wrap Dress', brand: 'Aurora', gender: 'F', category: 'DRS', basePrice: 70, discount: 0, colors: ['NVY', 'OLV'], featured: false, isNew: false, published: true },
  { code: 'P08', name: 'Straight Jeans', brand: 'Denimo', gender: 'M', category: 'JNS', basePrice: 59, discount: 0, colors: ['NVY', 'BLK'], featured: false, isNew: false, published: true },
  { code: 'P09', name: 'Skinny Jeans', brand: 'Denimo', gender: 'F', category: 'JNS', basePrice: 57, discount: 5, colors: ['NVY', 'BLK'], featured: false, isNew: true, published: true },
  { code: 'P10', name: 'Wool Scarf', brand: 'Stratus', gender: 'F', category: 'ACC', basePrice: 28, discount: 0, colors: ['RED', 'SND'], featured: false, isNew: false, published: true },
  { code: 'P11', name: 'Baseball Cap', brand: 'Nimbus', gender: 'M', category: 'ACC', basePrice: 18, discount: 0, colors: ['BLK', 'WHT'], featured: false, isNew: false, published: true },
  { code: 'P12', name: 'Street Sneakers', brand: 'Kicks', gender: 'M', category: 'SHO', basePrice: 85, discount: 10, colors: ['WHT', 'BLK'], featured: true, isNew: false, published: true },
  { code: 'P13', name: 'Trail Boots', brand: 'Kicks', gender: 'M', category: 'SHO', basePrice: 110, discount: 0, colors: ['OLV', 'BLK'], featured: false, isNew: true, published: false },
  { code: 'P14', name: 'Polo Shirt', brand: 'Cirrus', gender: 'M', category: 'TSH', basePrice: 32, discount: 0, colors: ['NVY', 'RED'], featured: false, isNew: false, published: true },
  { code: 'P15', name: 'Fleece Hoodie', brand: 'Stratus', gender: 'M', category: 'HOO', basePrice: 58, discount: 0, colors: ['OLV', 'BLK'], featured: false, isNew: true, published: true },
  { code: 'P16', name: 'Maxi Dress', brand: 'Aurora', gender: 'F', category: 'DRS', basePrice: 78, discount: 25, colors: ['SND', 'NVY'], featured: true, isNew: false, published: true },
];

export const CUSTOMERS = [
  { firstName: 'Emma', lastName: 'Johnson', email: 'emma.johnson@example.com', phone: '+1 555 0101', documentId: 'V10000001', address: '12 Maple Street, Austin', loyaltyPoints: 120 },
  { firstName: 'Liam', lastName: 'Smith', email: 'liam.smith@example.com', phone: '+1 555 0102', documentId: 'V10000002', address: '48 Oak Avenue, Denver', loyaltyPoints: 45 },
  { firstName: 'Sofia', lastName: 'Garcia', email: 'sofia.garcia@example.com', phone: '+1 555 0103', documentId: 'V10000003', address: '7 Pine Road, Miami', loyaltyPoints: 310 },
  { firstName: 'Noah', lastName: 'Brown', email: 'noah.brown@example.com', phone: '+1 555 0104', documentId: 'V10000004', address: '91 Cedar Lane, Seattle', loyaltyPoints: 0 },
  { firstName: 'Olivia', lastName: 'Martin', email: 'olivia.martin@example.com', phone: '+1 555 0105', documentId: 'V10000005', address: '23 Birch Court, Boston', loyaltyPoints: 75 },
];

export type SeedOrderStatus = 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled';

export interface OrderTemplate {
  customerEmail: string;
  status: SeedOrderStatus;
  items: { product: string; variantIndex: number; quantity: number }[];
}

export const ORDERS: OrderTemplate[] = [
  { customerEmail: 'emma.johnson@example.com', status: 'delivered', items: [{ product: 'P01', variantIndex: 0, quantity: 2 }, { product: 'P04', variantIndex: 1, quantity: 1 }] },
  { customerEmail: 'liam.smith@example.com', status: 'shipped', items: [{ product: 'P08', variantIndex: 2, quantity: 1 }] },
  { customerEmail: 'sofia.garcia@example.com', status: 'paid', items: [{ product: 'P06', variantIndex: 0, quantity: 1 }, { product: 'P10', variantIndex: 1, quantity: 2 }] },
  { customerEmail: 'noah.brown@example.com', status: 'pending', items: [{ product: 'P11', variantIndex: 0, quantity: 3 }] },
  { customerEmail: 'olivia.martin@example.com', status: 'cancelled', items: [{ product: 'P12', variantIndex: 3, quantity: 1 }] },
  { customerEmail: 'emma.johnson@example.com', status: 'pending', items: [{ product: 'P15', variantIndex: 1, quantity: 1 }, { product: 'P02', variantIndex: 0, quantity: 1 }] },
];
