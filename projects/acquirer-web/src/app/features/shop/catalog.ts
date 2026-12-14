/** Catalogue statique de la boutique de démonstration. Prix en centimes (entiers), jamais en float. */
export interface Product {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
  /** Couleur de la vignette (aucune image externe : CSP img-src 'self') */
  readonly color: string;
}

export const CATALOG: readonly Product[] = [
  { id: 'the-menthe', name: 'Thé à la menthe', description: 'Boîte de 250 g, gunpowder et menthe séchée.', priceCents: 4500, color: '#2e7d32' },
  { id: 'huile-argan', name: "Huile d'argan", description: 'Flacon de 100 ml, première pression à froid.', priceCents: 12_950, color: '#b26a00' },
  { id: 'babouches', name: 'Babouches en cuir', description: 'Cuir tanné à Fès, taille au choix.', priceCents: 29_900, color: '#8d3b2f' },
  { id: 'tajine', name: 'Tajine en terre cuite', description: 'Diamètre 30 cm, pour 4 personnes.', priceCents: 18_000, color: '#a1452a' },
  { id: 'savon-noir', name: 'Savon noir', description: "Pot de 200 g à l'huile d'olive.", priceCents: 3_550, color: '#37474f' },
  { id: 'tapis', name: 'Tapis berbère', description: 'Laine nouée main, 120 × 180 cm.', priceCents: 249_900, color: '#6a1b9a' },
];

export function findProduct(id: string): Product | undefined {
  return CATALOG.find((product) => product.id === id);
}
