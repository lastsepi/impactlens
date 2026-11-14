
import {
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Query
} from "@nestjs/common";

import { ComparisonService } from "./comparison.service.js";

@Controller("projects/:projectId/comparison")
export class ComparisonController {
    constructor(
        private readonly comparisonService: ComparisonService
    ) {}

    @Get()
    compareAnalysisRuns(
        @Param("projectId", ParseUUIDPipe) projectId: string,
        @Query("baseRunId", ParseUUIDPipe) baseRunId: string,
        @Query("targetRunId", ParseUUIDPipe) targetRunId: string
    ) {
        return this.comparisonService.compareAnalysisRuns(
            projectId,
            baseRunId,
            targetRunId
        );
    }
}
