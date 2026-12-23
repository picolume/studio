/* Loaded straight into place, so there is nothing to copy at the start. */
ENTRY(_start)
SECTIONS
{
    . = 0x10000000;
    .text : { *(.entry) *(.text*) *(.rodata*) *(.ARM.*) . = ALIGN(8); }
    . = 0x20000000;
    .data : { *(.data*) . = ALIGN(8);
        __init_array_start = .; KEEP(*(.init_array*)) __init_array_end = .; . = ALIGN(8); }
    .bss : { __bss_start = .; *(.bss*) *(COMMON) . = ALIGN(8); __bss_end = .; }
    __heap_start = .;
}
