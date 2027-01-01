'use strict';
// Starting text for the About page. Once you publish from the admin page,
// content/about.json is used instead of this.
const ABOUT_DEFAULTS = {
  headline: 'BUILDING SMART\nEMBEDDED\nSYSTEMS.',
  intro: 'Embedded system and firmware developer working with microcontrollers, embedded C and IoT to solve real-world problems.',
  messages: [],
  about: [
    { title: 'Embedded Systems', text: 'I strive to bridge the gap between hardware and software by designing embedded systems that integrate both areas seamlessly. I enjoy working at the component level to understand how circuits operate, while also writing efficient firmware that interacts directly with hardware resources like registers, timers, and peripherals.\n\nDebugging, testing, and optimizing embedded systems is something I genuinely enjoy, as it challenges both logical thinking and hardware intuition. My long-term goal is to engineer smart embedded solutions that are reliable, safe, and impactful in industries like automation, robotics, and healthcare.' },
    { title: 'Internet of Things', text: 'Currently, I am expanding my knowledge in the rapidly growing fields of the Internet of Things (IoT) and firmware development. I work with communication protocols like UART, SPI, and I2C while experimenting with wireless modules such as ESP32, Bluetooth, and GSM to build connected embedded solutions.\n\nMy interest lies in developing low-power, intelligent devices that can collect data, communicate efficiently, and respond to their environment in real time. Through personal projects and continuous learning, I aim to master embedded communication, RTOS concepts, and edge computing applications.' },
    { title: 'Firmware Development', text: "Firmware development is where hardware meets software, and I find this intersection incredibly exciting. Writing bare-metal code that directly controls hardware peripherals, optimizing for memory constraints, and ensuring real-time responsiveness are challenges I embrace daily.\n\nI'm experienced in working with ARM Cortex-M microcontrollers, writing device drivers, implementing communication protocols, and developing bootloaders. My goal is to create firmware that is not just functional, but maintainable, efficient, and robust enough for production environments." }
  ]
};
