declare module "react-hot-toast" {
  export const toast: {
    success: (text: string) => void;
    error: (text: string) => void;
    (text: string): void;
  };
  export default toast;
}
