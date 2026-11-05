export interface Color {
  id: string;
  name: string;
  code: string;
  hex: string;
}

export interface Size {
  id: string;
  name: string;
  code: string;
}

export interface Gender {
  id: string;
  name: string;
  code: string;
}

export abstract class ReferenceDataRepository {
  public abstract listColors(): Promise<Color[]>;
  public abstract listSizes(): Promise<Size[]>;
  public abstract listGenders(): Promise<Gender[]>;
}
