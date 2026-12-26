import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/* The same buttons as the .btn-* classes in index.css, which set how they look. One main button on a screen. */
const buttonVariants = cva('shrink-0 disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0', {
  variants: {
    variant: {
      default: 'btn-primary',
      secondary: 'btn-secondary',
      outline: 'btn-outline',
      ghost: 'btn-ghost',
      destructive: 'btn-destructive',
      ai: 'btn-ai',
      'ai-outline': 'btn-ai-soft',
      link: 'btn-ghost text-info underline-offset-4 hover:underline',
    },
    size: { default: '', sm: 'btn-sm', lg: 'btn-lg', icon: 'size-11 p-0' },
    full: { true: 'w-full', false: '' },
  },
  defaultVariants: { variant: 'default', size: 'default', full: false },
});

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, full, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp className={cn(buttonVariants({ variant, size, full, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
