import { IBoard } from './boardInterface';
import { HidBoard } from './hidBoard';
import { SimulatedBoard } from './simulatedBoard';

/**
 * Board Factory
 * Creates either a real or simulated board based on configuration
 */
export class BoardFactory {
    private static simulationMode: boolean | null = null;

    /**
     * Create a board instance (real or simulated)
     * @returns IBoard instance
     */
    static createBoard(): IBoard {
        if (this.isSimulationMode()) {
            console.log('[BoardFactory] Creating simulated board');
            return new SimulatedBoard();
        } else {
            console.log('[BoardFactory] Creating real hardware board');
            return new HidBoard();
        }
    }

    /**
     * Check if simulation mode is enabled
     * Priority:
     * 1. Explicitly set via setSimulationMode()
     * 2. Environment variable PINONE_SIMULATE
     * 3. Default to false (real hardware)
     */
    private static isSimulationMode(): boolean {
        // If explicitly set, use that
        if (this.simulationMode !== null) {
            return this.simulationMode;
        }

        // Check environment variable
        const envVar = process.env.PINONE_SIMULATE;
        if (envVar !== undefined) {
            return envVar === 'true' || envVar === '1' || envVar === 'yes';
        }

        // Default to real hardware
        return false;
    }

    /**
     * Explicitly set simulation mode
     * @param enabled - true for simulation, false for real hardware
     */
    static setSimulationMode(enabled: boolean): void {
        console.log('[BoardFactory] Simulation mode set to:', enabled);
        this.simulationMode = enabled;
    }

    /**
     * Get current simulation mode status
     */
    static getSimulationMode(): boolean {
        return this.isSimulationMode();
    }

    /**
     * Reset simulation mode to use environment variable
     */
    static resetSimulationMode(): void {
        this.simulationMode = null;
    }
}
