export const COLORS = [
  { code: 'BLK', name: 'Black', hex: '#212529' },
  { code: 'WHT', name: 'White', hex: '#f5f5f5' },
  { code: 'RED', name: 'Red', hex: '#d62828' },
  { code: 'NVY', name: 'Navy', hex: '#1d3557' },
  { code: 'OLV', name: 'Olive', hex: '#6b705c' },
  { code: 'SND', name: 'Sand', hex: '#e9c46a' },
];

export const SIZES = [
  { code: 'S', name: 'Small', sortOrder: 1 },
  { code: 'M', name: 'Medium', sortOrder: 2 },
  { code: 'L', name: 'Large', sortOrder: 3 },
  { code: 'XL', name: 'Extra Large', sortOrder: 4 },
];

export const GENDERS = [
  { code: 'M', name: 'Men' },
  { code: 'F', name: 'Women' },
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
  { firstName: 'Emma', lastName: 'Johnson', email: 'emma.johnson@example.com', phone: '+1 555 0101', address: '12 Maple Street, Austin', loyaltyPoints: 120 },
  { firstName: 'Liam', lastName: 'Smith', email: 'liam.smith@example.com', phone: '+1 555 0102', address: '48 Oak Avenue, Denver', loyaltyPoints: 45 },
  { firstName: 'Sofia', lastName: 'Garcia', email: 'sofia.garcia@example.com', phone: '+1 555 0103', address: '7 Pine Road, Miami', loyaltyPoints: 310 },
  { firstName: 'Noah', lastName: 'Brown', email: 'noah.brown@example.com', phone: '+1 555 0104', address: '91 Cedar Lane, Seattle', loyaltyPoints: 0 },
  { firstName: 'Olivia', lastName: 'Martin', email: 'olivia.martin@example.com', phone: '+1 555 0105', address: '23 Birch Court, Boston', loyaltyPoints: 75 },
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
