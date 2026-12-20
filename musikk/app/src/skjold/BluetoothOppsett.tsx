export type BluetoothProps = {
  filter: string;
  opptatt: boolean;
  fortsett: (vert: string) => Promise<string | null>;
  sok: () => void;
};

// På web brukes nettverkssøket.
export function BluetoothOppsett(_props: BluetoothProps) { return null; }
